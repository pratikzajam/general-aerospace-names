const { Pool } = require('pg');
const env = require('./env');

const poolConfig = env.databaseUrl
  ? { connectionString: env.databaseUrl }
  : {
      host: env.pg.host,
      port: env.pg.port,
      database: env.pg.database,
      user: env.pg.user,
      password: env.pg.password,
    };

const isServerless = Boolean(process.env.VERCEL);

const pool =
  global.__pgPool ||
  new Pool({
    ...poolConfig,
    max: isServerless ? 5 : 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });

if (!global.__pgPool) {
  global.__pgPool = pool;
  pool.on('error', (err) => {
    console.error('Unexpected PostgreSQL pool error:', err);
  });
}

/**
 * Execute a parameterized query using the shared connection pool.
 */
async function query(text, params = []) {
  return pool.query(text, params);
}

/**
 * Execute a callback inside an explicit PostgreSQL ACID transaction.
 * Automatically commits on success and rolls back on any thrown error.
 */
async function withTransaction(callback, activePool = pool) {
  const client = await activePool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      console.error('Failed to rollback transaction:', rollbackError);
    }
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  pool,
  query,
  withTransaction,
};

