<?php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

$DB_HOST = '127.0.0.1';
$DB_NAME = 'absen_smart';
$DB_USER = 'root';
$DB_PASS = '';

$body = json_decode(file_get_contents('php://input'), true) ?: [];

if (($body['action'] ?? '') === 'upload') {
    try {
        $relativePath = str_replace('\\', '/', trim((string)($body['path'] ?? '')));
        $relativePath = ltrim($relativePath, '/');
        if ($relativePath === '' || preg_match('#(^|/)\.{1,2}(/|$)#', $relativePath)) {
            throw new RuntimeException('Path upload tidak valid');
        }
        if (!preg_match('#^[a-zA-Z0-9._/-]+$#', $relativePath)) {
            throw new RuntimeException('Nama file upload tidak valid');
        }

        $dataUrl = (string)($body['data'] ?? '');
        if (!preg_match('#^data:[^;]+;base64,(.+)$#s', $dataUrl, $matches)) {
            throw new RuntimeException('Data gambar tidak valid');
        }
        $binary = base64_decode($matches[1], true);
        if ($binary === false) throw new RuntimeException('Data base64 tidak valid');

        $root = dirname(__DIR__);
        $targetDir = $root . DIRECTORY_SEPARATOR . 'uploads' . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, dirname($relativePath));
        if (!is_dir($targetDir) && !mkdir($targetDir, 0775, true) && !is_dir($targetDir)) {
            throw new RuntimeException('Folder upload tidak dapat dibuat');
        }
        $target = $root . DIRECTORY_SEPARATOR . 'uploads' . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $relativePath);
        if (file_put_contents($target, $binary) === false) throw new RuntimeException('File tidak dapat disimpan');

        $scriptDir = rtrim(dirname($_SERVER['SCRIPT_NAME'] ?? '/api/mysql.php'), '/');
        $appDir = dirname($scriptDir);
        $pathParts = explode('/', $relativePath);
        $encodedPath = implode('/', array_map('rawurlencode', $pathParts));
        $url = rtrim($appDir, '/') . '/uploads/' . $encodedPath;
        echo json_encode(['data' => ['path' => $relativePath], 'url' => $url ?: '/uploads/' . $relativePath]);
        exit;
    } catch (Throwable $e) {
        http_response_code(400);
        echo json_encode(['error' => $e->getMessage()]);
        exit;
    }
}

try {
    $pdo = new PDO("mysql:host=$DB_HOST;dbname=$DB_NAME;charset=utf8mb4", $DB_USER, $DB_PASS, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    ensureSettingColumns($pdo);
    ensureGuruPhotoColumn($pdo);

    $allowedTables = ['pengaturan_sekolah','jadwal','kelas_jadwal','siswa','guru','absensi_siswa','absensi_guru','wa_settings','wa_logs'];
    $table = $body['table'] ?? '';
    if (($body['action'] ?? '') === 'rpc') {
        echo json_encode(['data' => handleRpc($pdo, $body['name'] ?? '', $body['params'] ?? [])]);
        exit;
    }
    if (!in_array($table, $allowedTables, true)) throw new RuntimeException('Tabel tidak diizinkan');

    $operation = $body['operation'] ?? 'select';
    $filters = $body['filters'] ?? [];
    $columns = safeColumns($pdo, $table);

    if ($operation === 'select') {
        $select = $body['columns'] ?? '*';
        $sqlSelect = '*';
        if (strpos($select, 'siswa(') !== false) $sqlSelect = '*';
        elseif (strpos($select, 'guru(') !== false) $sqlSelect = '*';
        elseif ($select !== '*' && !preg_match('/^[a-zA-Z0-9_, *]+$/', $select)) $sqlSelect = '*';
        elseif ($select !== '*') $sqlSelect = '`' . str_replace(',', '`,`', str_replace(' ', '', $select)) . '`';

        $sql = "SELECT $sqlSelect FROM `$table`";
        [$where, $params] = buildWhere($pdo, $table, $filters);
        if ($where) $sql .= " WHERE $where";
        if (!empty($body['orders'])) {
            $parts = [];
            foreach ($body['orders'] as $o) {
                if (in_array($o['column'], $columns, true)) $parts[] = '`' . $o['column'] . '` ' . (!empty($o['ascending']) ? 'ASC' : 'DESC');
            }
            if ($parts) $sql .= ' ORDER BY ' . implode(',', $parts);
        }
        if (isset($body['limit'])) $sql .= ' LIMIT ' . max(0, (int)$body['limit']);
        if (isset($body['offset'])) $sql .= ' OFFSET ' . max(0, (int)$body['offset']);
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $data = $stmt->fetchAll();
        if ($table === 'absensi_siswa') {
            $studentStmt = $pdo->prepare('SELECT id,nama,kelas FROM siswa');
            $studentStmt->execute();
            $students = array_column($studentStmt->fetchAll(), null, 'id');
            foreach ($data as &$row) if (isset($row['siswa_id']) && isset($students[$row['siswa_id']])) $row['siswa'] = $students[$row['siswa_id']];
        }
        if ($table === 'absensi_guru') {
            $guruStmt = $pdo->prepare('SELECT id,nama,jabatan FROM guru');
            $guruStmt->execute();
            $gurus = array_column($guruStmt->fetchAll(), null, 'id');
            foreach ($data as &$row) if (isset($row['guru_id']) && isset($gurus[$row['guru_id']])) $row['guru'] = $gurus[$row['guru_id']];
        }
        echo json_encode(['data' => $data, 'count' => count($data)]);
        exit;
    }

    if ($operation === 'insert' || $operation === 'upsert') {
        $payload = is_array($body['payload']) ? $body['payload'] : [];
        $rows = (isset($payload[0]) && is_array($payload[0])) ? $payload : [$payload];
        $validRows = [];
        foreach ($rows as $row) {
            $row = array_filter($row, function($k) use ($columns) { return in_array($k, $columns, true); }, ARRAY_FILTER_USE_KEY);
            if ($row) $validRows[] = $row;
        }
        if (!$validRows) throw new RuntimeException('Tidak ada data valid');
        $keys = array_keys($validRows[0]);
        $prefix = $operation === 'upsert' ? 'INSERT IGNORE INTO' : 'INSERT INTO';
        $sql = $prefix . ' `' . $table . '` (`' . implode('`,`', $keys) . '`) VALUES ';
        $placeholders = '(' . implode(',', array_fill(0,count($keys),'?')) . ')';
        $sql .= implode(',', array_fill(0,count($validRows),$placeholders));
        $values = [];
        foreach ($validRows as $row) {
            foreach ($keys as $key) $values[] = $row[$key] ?? null;
        }
        $stmt = $pdo->prepare($sql);
        $stmt->execute($values);
        echo json_encode(['data' => ['inserted' => $stmt->rowCount()], 'count' => $stmt->rowCount()]);
        exit;
    }

    if ($operation === 'update') {
        $payload = $body['payload'] ?? [];
        $payload = array_filter($payload, function($k) use ($columns) { return in_array($k, $columns, true); }, ARRAY_FILTER_USE_KEY);
        if (!$payload) throw new RuntimeException('Tidak ada data update valid');
        [$where, $params] = buildWhere($pdo, $table, $filters);
        if (!$where) throw new RuntimeException('Update memerlukan filter');
        $sets = implode(',', array_map(fn($k)=>"`$k`=?", array_keys($payload)));
        $stmt = $pdo->prepare("UPDATE `$table` SET $sets WHERE $where");
        $stmt->execute(array_merge(array_values($payload), $params));
        echo json_encode(['data' => ['updated' => $stmt->rowCount()]]);
        exit;
    }

    if ($operation === 'delete') {
        [$where, $params] = buildWhere($pdo, $table, $filters);
        if (!$where) throw new RuntimeException('Delete massal memerlukan filter');
        $stmt = $pdo->prepare("DELETE FROM `$table` WHERE $where");
        $stmt->execute($params);
        echo json_encode(['data' => ['deleted' => $stmt->rowCount()]]);
        exit;
    }
    throw new RuntimeException('Operasi tidak didukung');
} catch (Throwable $e) {
    http_response_code(400);
    echo json_encode(['error' => $e->getMessage()]);
}

function safeColumns($pdo, $table) {
    $stmt = $pdo->prepare("SHOW COLUMNS FROM `$table`");
    $stmt->execute();
    return array_map(fn($r)=>$r['Field'], $stmt->fetchAll());
}

function ensureSettingColumns($pdo) {
    $columns = safeColumns($pdo, 'pengaturan_sekolah');
    $migrations = [
        'alamat' => 'TEXT NULL',
        'latitude' => 'DECIMAL(10,8) NULL',
        'longitude' => 'DECIMAL(11,8) NULL'
    ];
    foreach ($migrations as $column => $definition) {
        if (!in_array($column, $columns, true)) {
            $pdo->exec("ALTER TABLE `pengaturan_sekolah` ADD COLUMN `$column` $definition");
        }
    }
}

function ensureGuruPhotoColumn($pdo) {
    $columns = safeColumns($pdo, 'guru');
    if (!in_array('foto_url', $columns, true)) {
        $pdo->exec("ALTER TABLE `guru` ADD COLUMN `foto_url` TEXT NULL");
    }
}

function buildWhere($pdo, $table, $filters) {
    $columns = safeColumns($pdo, $table);
    $parts = []; $params = [];
    foreach ($filters as $f) {
        $col = $f['column'] ?? '';
        if (!in_array($col, $columns, true)) continue;
        $op = $f['op'] ?? 'eq';
        if ($op === 'eq') { $parts[] = "`$col`=?"; $params[] = $f['value']; }
        elseif ($op === 'neq') { $parts[] = "`$col`<>?"; $params[] = $f['value']; }
        elseif ($op === 'gte') { $parts[] = "`$col`>=?"; $params[] = $f['value']; }
        elseif ($op === 'lte') { $parts[] = "`$col`<=?"; $params[] = $f['value']; }
        elseif ($op === 'gt') { $parts[] = "`$col`>?"; $params[] = $f['value']; }
        elseif ($op === 'lt') { $parts[] = "`$col`<?"; $params[] = $f['value']; }
        elseif ($op === 'like' || $op === 'ilike') { $parts[] = "`$col` LIKE ?"; $params[] = str_replace('*','%', $f['value']); }
        elseif ($op === 'is') { if ($f['value'] === null) $parts[] = "`$col` IS NULL"; }
        elseif ($op === 'in') { $vals=$f['value']??[]; if($vals) { $parts[]="`$col` IN (" . implode(',',array_fill(0,count($vals),'?')) . ')'; $params=array_merge($params,$vals); } }
        elseif ($op === 'not' && ($f['notOp'] ?? '') === 'is' && $f['value'] === null) $parts[] = "`$col` IS NOT NULL";
    }
    return [implode(' AND ', $parts), $params];
}

function handleRpc($pdo, $name, $p) {
    if ($name === 'rpc_login') {
        $stmt = $pdo->prepare("SELECT * FROM users WHERE username=? AND password=?");
        $stmt->execute([$p['p_username'] ?? '', $p['p_password'] ?? '']);
        $u = $stmt->fetch();
        if (!$u) {
            $stmt = $pdo->prepare('SELECT * FROM guru WHERE nip=? AND password=?');
            $stmt->execute([$p['p_username'] ?? '', $p['p_password'] ?? '']);
            $g = $stmt->fetch();
            if (!$g) return ['status'=>'error','message'=>'Username atau password salah'];
            $u = ['id'=>$g['id'],'username'=>$g['nip'],'nip'=>$g['nip'],'nama_lengkap'=>$g['nama'],'role'=>'guru'];
        }
        unset($u['password']);
        return ['status'=>'success','user'=>$u];
    }
    if ($name === 'rpc_change_password') {
        $stmt = $pdo->prepare('UPDATE users SET password=? WHERE id=?');
        $stmt->execute([$p['p_new_password'] ?? '', $p['p_user_id'] ?? 0]);
        return ['status'=>'success'];
    }
    if ($name === 'rpc_get_wa_settings') {
        $stmt=$pdo->query('SELECT * FROM wa_settings LIMIT 1'); return $stmt->fetch() ?: [];
    }
    if ($name === 'rpc_get_wa_logs') {
        $stmt=$pdo->prepare('SELECT * FROM wa_logs ORDER BY id DESC LIMIT ?'); $stmt->execute([(int)($p['p_limit'] ?? 30)]); return $stmt->fetchAll();
    }
    if ($name === 'rpc_save_wa_settings') {
        $map=['p_is_enabled'=>'is_enabled','p_provider'=>'provider','p_api_url'=>'api_url','p_api_token'=>'api_token','p_send_rule'=>'send_rule','p_template_masuk'=>'template_masuk','p_template_pulang'=>'template_pulang'];
        $payload=[]; foreach($map as $pk=>$k) if(array_key_exists($pk,$p)) $payload[$k]=$p[$pk];
        $cols=array_keys($payload);
        if(!$cols) return ['status'=>'success'];
        $set=implode(',',array_map(fn($k)=>"`$k`=?",array_keys($payload)));
        $stmt=$pdo->prepare('UPDATE wa_settings SET '.$set.' WHERE id=(SELECT id FROM (SELECT id FROM wa_settings LIMIT 1) x)');
        $stmt->execute(array_values($payload));
        return ['status'=>'success'];
    }
    if ($name === 'rpc_test_wa') return ['status'=>'info','message'=>'Tes WA MySQL perlu integrasi server gateway; konfigurasi tersimpan untuk implementasi lanjutan.'];
    if ($name === 'rpc_add_guru') {
        $map=['p_nip'=>'nip','p_nama'=>'nama','p_jabatan'=>'jabatan','p_jadwal_id'=>'jadwal_id','p_password'=>'password','p_no_hp'=>'no_hp'];
        $payload=[]; foreach($map as $pk=>$k) if(array_key_exists($pk,$p)) $payload[$k]=$p[$pk];
        if(!isset($payload['role'])) $payload['role']='guru';
        if (isset($payload['nip']) && isset($payload['nama'])) {
            $u=$pdo->prepare("INSERT IGNORE INTO users (username,nama_lengkap,password,role) VALUES (?,?,?, 'guru')");
            $u->execute([$payload['nip'],$payload['nama'],$payload['password'] ?? 'guru123']);
        }
        $cols=array_keys($payload); $stmt=$pdo->prepare('INSERT INTO guru (`'.implode('`,`',$cols).'`) VALUES ('.implode(',',array_fill(0,count($cols),'?')).')');
        $stmt->execute(array_values($payload)); return ['status'=>'success','id'=>$pdo->lastInsertId()];
    }
    if ($name === 'rpc_update_guru') {
        $map=['p_nip'=>'nip','p_nama'=>'nama','p_jabatan'=>'jabatan','p_jadwal_id'=>'jadwal_id','p_password'=>'password','p_no_hp'=>'no_hp'];
        $payload=[]; foreach($map as $pk=>$k) if(array_key_exists($pk,$p)) $payload[$k]=$p[$pk];
        if(!$payload) return ['status'=>'success'];
        $sets=implode(',',array_map(fn($k)=>"`$k`=?",array_keys($payload))); $stmt=$pdo->prepare("UPDATE guru SET $sets WHERE id=?");
        $stmt->execute(array_merge(array_values($payload),[$p['p_guru_id'] ?? $p['p_id'] ?? 0])); return ['status'=>'success'];
    }
    if ($name === 'rpc_apply_jadwal_all_guru') {
        $stmt=$pdo->prepare('UPDATE guru SET jadwal_id=?'); $stmt->execute([$p['p_jadwal_id'] ?? null]); return ['status'=>'success'];
    }
    if ($name === 'rpc_absen_siswa') {
        $stmt=$pdo->prepare('SELECT * FROM siswa WHERE barcode_token=? OR nisn=?');
        $stmt->execute([$p['p_token'] ?? '', $p['p_token'] ?? '']);
        $s=$stmt->fetch();
        if(!$s) return ['status'=>'error','message'=>'Siswa tidak ditemukan'];
        $today=date('Y-m-d'); $now=date('H:i:s');
        $mode=$p['p_mode'] ?? 'masuk';
        if($mode==='masuk') {
            $stmt=$pdo->prepare('INSERT INTO absensi_siswa (siswa_id,tanggal,waktu_masuk,status,jadwal_nama) VALUES (?,?,?,?,?)');
            $stmt->execute([$s['id'],$today,$now,'Hadir','']);
        } else {
            $stmt=$pdo->prepare("UPDATE absensi_siswa SET waktu_pulang=? WHERE siswa_id=? AND tanggal=?");
            $stmt->execute([$now,$s['id'],$today]);
        }
        return ['status'=>'success','message'=>'Absensi siswa tercatat','siswa'=>$s];
    }
    if ($name === 'rpc_absen_guru') {
        $stmt=$pdo->prepare('SELECT * FROM guru WHERE id=?'); $stmt->execute([$p['p_guru_id'] ?? 0]); $g=$stmt->fetch();
        if(!$g) return ['status'=>'error','message'=>'Guru tidak ditemukan'];
        $today=date('Y-m-d'); $now=date('H:i:s'); $mode=$p['p_mode'] ?? 'masuk';
        if($mode==='masuk') {
            $stmt=$pdo->prepare('INSERT INTO absensi_guru (guru_id,tanggal,waktu_masuk,status,foto_url,lat,lng,keterangan) VALUES (?,?,?,?,?,?,?,?)');
            $stmt->execute([$g['id'],$today,$now,'Hadir',$p['p_foto_url'] ?? '',$p['p_lat'] ?? null,$p['p_lng'] ?? null,$p['p_keterangan'] ?? '']);
        } else {
            $stmt=$pdo->prepare("UPDATE absensi_guru SET waktu_pulang=? WHERE guru_id=? AND tanggal=?");
            $stmt->execute([$now,$g['id'],$today]);
        }
        return ['status'=>'success','message'=>'Absensi guru tercatat'];
    }
    throw new RuntimeException('RPC MySQL tidak dikenal: '.$name);
}
