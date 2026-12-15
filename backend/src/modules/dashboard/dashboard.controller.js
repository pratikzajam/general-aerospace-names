const dashboardService = require('./dashboard.service');

async function getSummary(_req, res, next) {
  try {
    const summary = await dashboardService.getDashboardSummary();
    res.status(200).json({
      success: true,
      data: summary,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getSummary,
};

