const ordersService = require('./orders.service');

async function create(req, res, next) {
  try {
    const result = await ordersService.createOrder({
      userId: req.user.id,
      ...req.body,
    });
    res.status(201).json({
      success: true,
      message: 'Order created and stock deducted successfully.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

async function list(req, res, next) {
  try {
    const data = await ordersService.listOrders(req.query);
    res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    next(err);
  }
}

async function getOne(req, res, next) {
  try {
    const order = await ordersService.getOrderById(req.params.id);
    res.status(200).json({
      success: true,
      data: { order },
    });
  } catch (err) {
    next(err);
  }
}

async function complete(req, res, next) {
  try {
    const order = await ordersService.completeOrder(req.params.id);
    res.status(200).json({
      success: true,
      message: 'Order marked as completed.',
      data: { order },
    });
  } catch (err) {
    next(err);
  }
}

async function cancel(req, res, next) {
  try {
    const order = await ordersService.cancelOrder(req.params.id);
    res.status(200).json({
      success: true,
      message: 'Order cancelled and inventory restored.',
      data: { order },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  create,
  list,
  getOne,
  complete,
  cancel,
};

