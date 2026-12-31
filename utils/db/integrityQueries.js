// Orders whose stored total differs from the sum of their items. An empty result is healthy.
const ORDER_TOTAL_MISMATCHES = `
  SELECT o.id, o.total_cents AS storedTotal,
         COALESCE(SUM(i.quantity * i.unit_price_cents), 0) AS itemsTotal
    FROM orders o
    LEFT JOIN order_items i ON i.order_id = o.id
   GROUP BY o.id, o.total_cents
  HAVING storedTotal <> itemsTotal`;

// Current stock plus everything in placed orders. This must always equal the starting stock.
const STOCK_ACCOUNTED_FOR = `
  SELECT p.id, p.stock + COALESCE(SUM(CASE WHEN o.status = 'PLACED' THEN i.quantity END), 0) AS units
    FROM products p
    LEFT JOIN order_items i ON i.product_id = p.id
    LEFT JOIN orders o ON o.id = i.order_id
   GROUP BY p.id, p.stock
   ORDER BY p.id`;

// Placed-order spend for every customer, including customers without orders.
const CUSTOMER_SPEND = `
  SELECT c.id, c.name, COUNT(o.id) AS orders, COALESCE(SUM(o.total_cents), 0) AS spentCents
    FROM customers c
    LEFT JOIN orders o ON o.customer_id = c.id AND o.status = 'PLACED'
   GROUP BY c.id, c.name
   ORDER BY c.id`;

module.exports = { CUSTOMER_SPEND, ORDER_TOTAL_MISMATCHES, STOCK_ACCOUNTED_FOR };
