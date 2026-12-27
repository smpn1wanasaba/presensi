(function () {
  'use strict';

  function request(apiUrl, body) {
    return fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().catch(function () { throw new Error('Respons API MySQL tidak valid'); });
    }).then(function (j) {
      if (j.error) throw new Error(j.error);
      return j;
    });
  }

  function Query(apiUrl, table, operation) {
    this.apiUrl = apiUrl;
    this.table = table;
    this.operation = operation || 'select';
    this.payload = null;
    this.columns = '*';
    this.filters = [];
    this.orders = [];
    this.limitValue = null;
  }

  Query.prototype.select = function (columns) { this.columns = columns || '*'; if (this.operation === 'select') return this; this.operation = 'select'; return this; };
  Query.prototype.insert = function (payload) { this.operation = 'insert'; this.payload = payload; return this; };
  Query.prototype.update = function (payload) { this.operation = 'update'; this.payload = payload; return this; };
  Query.prototype.upsert = function (payload) { this.operation = 'upsert'; this.payload = payload; return this; };
  Query.prototype.delete = function () { this.operation = 'delete'; return this; };
  ['eq','neq','gte','lte','gt','lt','like','ilike','is'].forEach(function (name) {
    Query.prototype[name] = function (column, value) { this.filters.push({ op: name, column: column, value: value }); return this; };
  });
  Query.prototype.not = function (column, op, value) { this.filters.push({ op: 'not', column: column, notOp: op, value: value }); return this; };
  Query.prototype.in = function (column, values) { this.filters.push({ op: 'in', column: column, value: values }); return this; };
  Query.prototype.or = function () { return this; };
  Query.prototype.order = function (column, opts) { this.orders.push({ column: column, ascending: !(opts && opts.ascending === false) }); return this; };
  Query.prototype.limit = function (value) { this.limitValue = value; return this; };
  Query.prototype.range = function (from, to) { this.limitValue = to - from + 1; this.offsetValue = from; return this; };
  Query.prototype.maybeSingle = function () { this.singleMode = 'maybe'; return this.execute(); };
  Query.prototype.single = function () { this.singleMode = 'single'; return this.execute(); };
  Query.prototype.then = function (resolve, reject) { return this.execute().then(resolve, reject); };
  Query.prototype.execute = function () {
    var q = this;
    return request(q.apiUrl, {
      action: 'query',
      table: q.table,
      operation: q.operation,
      columns: q.columns,
      payload: q.payload,
      filters: q.filters,
      orders: q.orders,
      limit: q.limitValue,
      offset: q.offsetValue,
      single: q.singleMode
    }).then(function (j) {
      var data = j.data;
      if (q.singleMode === 'maybe' && Array.isArray(data)) data = data[0] || null;
      if (q.singleMode === 'single' && Array.isArray(data)) data = data[0] || null;
      return { data: data, error: j.error ? { message: j.error } : null, count: j.count };
    });
  };

  function createMysqlClient(apiUrl) {
    apiUrl = apiUrl || 'api/mysql.php';
    var uploadedUrls = {};
    return {
      from: function (table) { return new Query(apiUrl, table); },
      rpc: function (name, params) {
        return request(apiUrl, { action: 'rpc', name: name, params: params || {} })
          .then(function (j) { return { data: j.data, error: j.error ? { message: j.error } : null }; });
      },
      storage: {
        from: function () {
          return {
            upload: function (path, blob) {
              return new Promise(function (resolve, reject) {
                var reader = new FileReader();
                reader.onerror = function () { reject(new Error('Tidak dapat membaca file untuk upload')); };
                reader.onload = function () {
                  request(apiUrl, { action: 'upload', path: path, data: reader.result })
                    .then(function (j) {
                      uploadedUrls[path] = j.url;
                      resolve({ data: j, error: null });
                    })
                    .catch(function (e) { resolve({ error: e }); });
                };
                reader.readAsDataURL(blob);
              });
            },
            getPublicUrl: function (path) {
              if (uploadedUrls[path]) return { data: { publicUrl: uploadedUrls[path] } };
              var base = new URL(apiUrl, window.location.href);
              var publicUrl = new URL('../uploads/' + String(path || '').replace(/^\/+/, ''), base).href;
              return { data: { publicUrl: publicUrl } };
            }
          };
        }
      }
    };
  }

  window.createMysqlClient = createMysqlClient;
})();
