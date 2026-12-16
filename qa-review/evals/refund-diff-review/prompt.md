---
tags: [skill-creator]
max_turns: 150
timeout_seconds: 3000
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

pls review this PR from a QA point of view, are we ok to merge? need a md + html report

```diff
diff --git a/src/orders/refund.ts b/src/orders/refund.ts
--- a/src/orders/refund.ts
+++ b/src/orders/refund.ts
@@ -1,22 +1,30 @@
 import { db } from '../db';
 import { payments } from '../payments';
 import { audit } from '../audit';

-export async function refundOrder(orderId: string, user: User) {
-  if (!user.roles.includes('support')) throw new ForbiddenError();
-  const order = await db.orders.findById(orderId);
-  if (!order) throw new NotFoundError();
-  await payments.refund(order.paymentId, order.totalCents);
-  await db.orders.update(orderId, { status: 'refunded' });
-  await audit.log('refund', { orderId, by: user.id });
-}
+export async function refundOrder(orderId: string, user: User, amount?: number) {
+  const order = await db.orders.findById(orderId);
+  if (!order) throw new NotFoundError();
+  const refundCents = amount ? Math.floor(amount * 100) : order.totalCents;
+  if (refundCents > order.totalCents) throw new BadRequestError('Too much');
+  payments.refund(order.paymentId, refundCents);
+  const refundedCents = (order.refundedCents ?? 0) + refundCents;
+  await db.orders.update(orderId, {
+    refundedCents,
+    status: refundedCents >= order.totalCents ? 'refunded' : 'partially_refunded',
+  });
+  await audit.log('refund', { orderId, by: user.id, refundCents });
+}
diff --git a/test/refund.test.ts b/test/refund.test.ts
--- a/test/refund.test.ts
+++ b/test/refund.test.ts
@@ -10,3 +10,9 @@
+  it('refunds part of an order', async () => {
+    const order = await createOrder({ totalCents: 5000 });
+    await refundOrder(order.id, supportUser, 20);
+    const updated = await db.orders.findById(order.id);
+    expect(updated.status).toBe('partially_refunded');
+  });
```
