const productsService = require('./products.service');

async function list(req, res, next) {
  try {
    const data = await productsService.listProducts(req.query);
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
    const product = await productsService.getProductById(req.params.id);
    res.status(200).json({
      success: true,
      data: { product },
    });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const result = await productsService.createProduct(req.body);
    res.status(201).json({
      success: true,
      message: 'Product created successfully.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const result = await productsService.updateProduct(req.params.id, req.body);
    res.status(200).json({
      success: true,
      message: 'Product updated successfully.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    const deleted = await productsService.deleteProduct(req.params.id);
    res.status(200).json({
      success: true,
      message: 'Product deleted successfully.',
      data: { product: deleted },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  list,
  getOne,
  create,
  update,
  remove,
};

