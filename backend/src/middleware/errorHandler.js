const AppError = require('../utils/AppError');

/**
 * Centralized Express error handler translating operational, validation, and PostgreSQL errors.
 */
function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  // PostgreSQL unique constraint violation
  if (err.code === '23505') {
    const detail = err.detail || '';
    const isSku = err.constraint === 'idx_products_sku_active' || detail.toLowerCase().includes('sku');
    const isEmail = detail.toLowerCase().includes('email');
    const message = isSku
      ? 'A product with this SKU already exists.'
      : isEmail
        ? 'An account with this email already exists.'
        : 'Duplicate resource violates unique constraint.';

    return res.status(409).json({
      success: false,
      message,
    });
  }

  // PostgreSQL check / foreign key violations
  if (err.code === '23514' || err.code === '23503' || err.code === '22P02') {
    return res.status(400).json({
      success: false,
      message: 'Invalid data or constraint violation.',
    });
  }

  // Serialization / deadlock failure
  if (err.code === '40001' || err.code === '40P01') {
    return res.status(409).json({
      success: false,
      message: 'Concurrent modification detected. Please retry your request.',
    });
  }

  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired authentication token.',
    });
  }

  console.error('Unhandled error:', err);
  return res.status(500).json({
    success: false,
    message: 'Internal server error.',
  });
}

module.exports = errorHandler;

