import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiRequest } from '../api/client';

export default function ProductFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const [form, setForm] = useState({
    sku: '',
    name: '',
    category: '',
    price: '',
    stockQuantity: '',
    lowStockThreshold: '10',
    description: '',
  });
  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isEdit) return;
    apiRequest(`/products/${id}`)
      .then((res) => {
        const p = res.data.product;
        setForm({
          sku: p.sku,
          name: p.name,
          category: p.category,
          price: String(p.price),
          stockQuantity: String(p.stockQuantity),
          lowStockThreshold: String(p.lowStockThreshold),
          description: p.description || '',
        });
      })
      .catch((err) => setError(err.message || 'Failed to load product.'))
      .finally(() => setLoading(false));
  }, [id, isEdit]);

  function handleChange(e) {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    const payload = {
      sku: form.sku.trim(),
      name: form.name.trim(),
      category: form.category.trim(),
      price: Number(form.price),
      stockQuantity: Number(form.stockQuantity),
      lowStockThreshold: Number(form.lowStockThreshold),
      description: form.description.trim(),
    };

    try {
      if (isEdit) {
        await apiRequest(`/products/${id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      navigate('/products');
    } catch (err) {
      setError(err.message || 'Failed to save product.');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <div className="card">Loading product details...</div>;
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{isEdit ? 'Edit Product' : 'Add New Product'}</h1>
          <p className="page-subtitle">Admin inventory management</p>
        </div>
        <Link to="/products" className="btn btn-secondary">
          Back to Products
        </Link>
      </div>

      <div className="card" style={{ maxWidth: 720 }}>
        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-grid">
            <div className="form-group">
              <label className="form-label" htmlFor="sku">SKU *</label>
              <input
                id="sku"
                name="sku"
                className="input"
                value={form.sku}
                onChange={handleChange}
                required
                placeholder="ELEC-1005"
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="category">Category *</label>
              <input
                id="category"
                name="category"
                className="input"
                value={form.category}
                onChange={handleChange}
                required
                placeholder="Electronics"
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="name">Product Name *</label>
            <input
              id="name"
              name="name"
              className="input"
              value={form.name}
              onChange={handleChange}
              required
              placeholder="Wireless Barcode Scanner"
            />
          </div>

          <div className="form-grid">
            <div className="form-group">
              <label className="form-label" htmlFor="price">Unit Price ($) *</label>
              <input
                id="price"
                name="price"
                type="number"
                step="0.01"
                min="0"
                className="input"
                value={form.price}
                onChange={handleChange}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="stockQuantity">Stock Quantity *</label>
              <input
                id="stockQuantity"
                name="stockQuantity"
                type="number"
                step="1"
                min="0"
                className="input"
                value={form.stockQuantity}
                onChange={handleChange}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="lowStockThreshold">Low-Stock Threshold *</label>
              <input
                id="lowStockThreshold"
                name="lowStockThreshold"
                type="number"
                step="1"
                min="0"
                className="input"
                value={form.lowStockThreshold}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="description">Description</label>
            <textarea
              id="description"
              name="description"
              rows={3}
              className="textarea"
              value={form.description}
              onChange={handleChange}
              placeholder="Optional warehouse notes or specifications..."
            />
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : isEdit ? 'Update Product' : 'Create Product'}
            </button>
            <Link to="/products" className="btn btn-secondary">
              Cancel
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}

