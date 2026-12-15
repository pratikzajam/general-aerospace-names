const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const defaultDb = require('../../config/db');
const env = require('../../config/env');
const AppError = require('../../utils/AppError');

const SALT_ROUNDS = 10;

function formatUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    createdAt: row.created_at,
  };
}

function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

async function register({ name, email, password, role }, db = defaultDb) {
  const existing = await db.query(
    'SELECT id FROM users WHERE LOWER(email) = LOWER($1)',
    [email]
  );
  if (existing.rowCount > 0) {
    throw new AppError('An account with this email already exists.', 409);
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const result = await db.query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ($1, $2, $3, $4)
     RETURNING id, name, email, role, created_at`,
    [name, email, passwordHash, role]
  );

  const user = formatUser(result.rows[0]);
  const token = signToken(user);
  return { user, token };
}

async function login({ email, password }, db = defaultDb) {
  const result = await db.query(
    `SELECT id, name, email, password_hash, role, created_at
     FROM users
     WHERE LOWER(email) = LOWER($1)`,
    [email]
  );

  if (result.rowCount === 0) {
    throw new AppError('Invalid email or password.', 401);
  }

  const row = result.rows[0];
  const isValidPassword = await bcrypt.compare(password, row.password_hash);
  if (!isValidPassword) {
    throw new AppError('Invalid email or password.', 401);
  }

  const user = formatUser(row);
  const token = signToken(user);
  return { user, token };
}

async function getProfile(userId, db = defaultDb) {
  const result = await db.query(
    'SELECT id, name, email, role, created_at FROM users WHERE id = $1',
    [userId]
  );
  if (result.rowCount === 0) {
    throw new AppError('User not found.', 404);
  }
  return formatUser(result.rows[0]);
}

module.exports = {
  register,
  login,
  getProfile,
};

