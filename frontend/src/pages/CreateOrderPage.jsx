import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiRequest } from '../api/client';

export default function CreateOrderPage() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [customerName, setCustomerName] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedItems, setSelectedItems] = useState([]);
  const [pickerProductId, setPickerProductId] = useState('');
  const [pickerQty, setPickerQty] = useState('1');
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/products?limit=100')
      .then((res) => {
        const list = res.data.items;
        setProducts(list);
        if (list.length > 0) {
          setPickerProductId(String(list[0].id));
        }
      })
      .catch((err) => setError(err.message || 'Failed to load products.'))
      .finally(() => setLoadingProducts(false));
  }, []);

  function addItemToOrder() {
    const productId = Number(pickerProductId);
    const quantity = Number(pickerQty);
    if (!productId || !Number.isInteger(quantity) || quantity <= 0) {
      setError('Select a product and enter a quantity of at least 1.');
      return;
    }

    const product = products.find((p) => p.id === productId);
    if (!product) return;

    setError('');
    setSelectedItems((prev) => {
      const existing = prev.find((item) => item.productId === productId);
      if (existing) {
        return prev.map((item) =>
          item.productId === productId
            ? { ...item, quantity: item.quantity + quantity }
            : item
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          sku: product.sku,
          name: product.name,
          price: product.price,
          availableStock: product.stockQuantity,
          quantity,
        },
      ];
    });
    setPickerQty('1');
  }

  function updateItemQuantity(productId, qtyValue) {
    const qty = Math.max(1, Number(qtyValue) || 1);
    setSelectedItems((prev) =>
      prev.map((item) =>
        item.productId === productId ? { ...item, quantity: qty } : item
      )
    );
  }

  function removeItem(productId) {
    setSelectedItems((prev) => prev.filter((item) => item.productId !== productId));
  }

  const estimatedTotal = selectedItems.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );

  async function handleSubmitOrder(e) {
    e.preventDefault();
    if (selectedItems.length === 0) {
      setError('Add at least one product to create an order.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      await apiRequest('/orders', {
        method: 'POST',
        body: JSON.stringify({
          customerName: customerName.trim(),
          notes: notes.trim(),
          items: selectedItems.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
        }),
      });
      navigate('/orders');
    } catch (err) {
      setError(err.message || 'Order creation failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Create Customer Order</h1>
          <p className="page-subtitle">
            Atomic multi-product order processing with transactional stock validation
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="grid-2">
        <div className="card">
          <h2 className="card-title">1. Add Products</h2>

          {loadingProducts ? (
            <p>Loading inventory...</p>
          ) : (
            <>
              <div className="form-group">
                <label className="form-label" htmlFor="productPicker">Product</label>
                <select
                  id="productPicker"
                  className="select"
                  value={pickerProductId}
                  onChange={(e) => setPickerProductId(e.target.value)}
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku}) — ${p.price.toFixed(2)} | Stock: {p.stockQuantity}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="pickerQty">Quantity</label>
                <div style={{ display: 'flex', gap: 10 }}>
                  <input
                    id="pickerQty"
                    type="number"
                    min="1"
                    className="input"
                    value={pickerQty}
                    onChange={(e) => setPickerQty(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={addItemToOrder}
                    disabled={!pickerProductId}
                  >
                    + Add Item
                  </button>
                </div>
              </div>
            </>
          )}

          <h2 className="card-title" style={{ marginTop: 22 }}>2. Customer Details</h2>
          <form id="create-order-form" onSubmit={handleSubmitOrder}>
            <div className="form-group">
              <label className="form-label" htmlFor="customerName">Customer / Organization *</label>
              <input
                id="customerName"
                className="input"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                required
                minLength={2}
                placeholder="Apex Aerospace Logistics"
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="notes">Order Notes</label>
              <textarea
                id="notes"
                rows={3}
                className="textarea"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Priority dispatch or warehouse dock instructions..."
              />
            </div>
          </form>
        </div>

        <div className="card">
          <h2 className="card-title">Order Summary</h2>

          {selectedItems.length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>
              No items added yet. Select products from the left panel.
            </p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Price</th>
                    <th>Qty</th>
                    <th>Subtotal</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {selectedItems.map((item) => {
                    const exceedsStock = item.quantity > item.availableStock;
                    return (
                      <tr key={item.productId}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{item.name}</div>
                          <div
                            style={{
                              fontSize: '0.78rem',
                              color: exceedsStock ? 'var(--danger)' : 'var(--text-muted)',
                            }}
                          >
                            {item.sku} • Available: {item.availableStock}
                          </div>
                        </td>
                        <td>${item.price.toFixed(2)}</td>
                        <td style={{ width: 90 }}>
                          <input
                            type="number"
                            min="1"
                            className="input"
                            value={item.quantity}
                            onChange={(e) =>
                              updateItemQuantity(item.productId, e.target.value)
                            }
                          />
                        </td>
                        <td>${(item.price * item.quantity).toFixed(2)}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => removeItem(item.productId)}
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div
            style={{
              marginTop: 18,
              paddingTop: 14,
              borderTop: '1px solid var(--border)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                Estimated Total (verified by server)
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 700 }}>
                ${estimatedTotal.toFixed(2)}
              </div>
            </div>

            <button
              type="submit"
              form="create-order-form"
              className="btn btn-primary"
              disabled={submitting || selectedItems.length === 0}
            >
              {submitting ? 'Processing Transaction...' : 'Confirm & Place Order'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

