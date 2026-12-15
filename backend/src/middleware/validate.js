const AppError = require('../utils/AppError');

/**
 * Validate req.body, req.query, and/or req.params using Zod schemas.
 */
function validate({ body, query, params }) {
  return (req, _res, next) => {
    try {
      if (body) {
        req.body = body.parse(req.body);
      }
      if (query) {
        req.query = query.parse(req.query);
      }
      if (params) {
        req.params = params.parse(req.params);
      }
      next();
    } catch (err) {
      if (err.name === 'ZodError') {
        const issues = err.errors.map((issue) => ({
          field: issue.path.join('.') || 'request',
          message: issue.message,
        }));
        return next(new AppError('Validation failed.', 400, issues));
      }
      return next(err);
    }
  };
}

module.exports = validate;

