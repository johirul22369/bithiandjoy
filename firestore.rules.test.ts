/**
 * JOY & BITHI — Dirty Dozen Firestore Security Rule Verification Spec
 * Maps the 12 adversarial payloads from security_spec.md to expected PERMISSION_DENIED assertions
 * for @firebase/rules-unit-testing execution against the Firebase Emulator Suite.
 */

export interface DirtyDozenCase {
  id: string;
  title: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_TEST_CASES: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    title: 'Self-Admin Escalation',
    collectionPath: 'admins/attacker_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'attacker_uid', email: 'attacker@example.com', displayName: 'Attacker', role: 'owner' }
  },
  {
    id: 'DD-02',
    title: 'Unverified Admin Email Spoof',
    collectionPath: 'products/prod_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { title: 'Spoof Product', regularPrice: 1 }
  },
  {
    id: 'DD-03',
    title: 'Payment Forgery on Order Create',
    collectionPath: 'orders/ord_forged_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'Order Placed', paymentVerified: true, paymentStatus: 'Paid' }
  },
  {
    id: 'DD-04',
    title: 'Order Status Shortcut',
    collectionPath: 'orders/ord_shortcut_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'Delivered', paymentVerified: false }
  },
  {
    id: 'DD-05',
    title: 'Orphaned Order without Atomic OrderTracking',
    collectionPath: 'orders/ord_orphan_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'Order Placed', paymentVerified: false, trackingLookupId: 'missing_doc_hash' }
  },
  {
    id: 'DD-06',
    title: 'Customer Order Tampering',
    collectionPath: 'orders/ord_existing_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { totalAmount: 1, status: 'Delivered' }
  },
  {
    id: 'DD-07',
    title: 'PII Scraping via List Query on Orders',
    collectionPath: 'orders',
    operation: 'list',
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-08',
    title: 'Shadow Field Injection on User Profile',
    collectionPath: 'users/user_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { displayName: 'Legit', isAdmin: true }
  },
  {
    id: 'DD-09',
    title: 'Unverified Purchase Review Spam',
    collectionPath: 'reviews/rev_spam_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { productId: 'prod_1', orderId: 'non_delivered_order', rating: 5 }
  },
  {
    id: 'DD-10',
    title: 'Path Variable ID Poisoning',
    collectionPath: 'orders/invalid$id$with$illegal$chars',
    operation: 'create',
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-11',
    title: 'Client Timestamp Forgery',
    collectionPath: 'categories/cat_backdate',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { name: 'Backdated', createdAt: '2020-01-01T00:00:00Z' }
  },
  {
    id: 'DD-12',
    title: 'Audit Log Tampering / Deletion',
    collectionPath: 'auditLogs/log_1',
    operation: 'delete',
    expected: 'PERMISSION_DENIED'
  }
];
