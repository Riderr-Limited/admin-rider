const BASE_URL = 'https://riderr-backend.onrender.com/api';

function getToken() {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('accessToken');
}

// Builds a query string, dropping empty/undefined values so the backend
// doesn't receive filters like `?status=` (which some handlers treat as set).
export type MerchantBillingBody = {
  billingMode?: 'prepaid' | 'postpaid';
  billingPeriod?: 'weekly' | 'monthly';
  paymentTermsDays?: number;
  creditLimit?: number;
  /** true: only admins can change the mode or period (the merchant gets 403 BILLING_LOCKED). */
  billingLocked?: boolean;
};

function qs(params?: Record<string, string | number | boolean | undefined | null>) {
  if (!params) return '';
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') clean[k] = String(v);
  }
  const s = new URLSearchParams(clean).toString();
  return s ? `?${s}` : '';
}

// Errors carry the backend's `code` (e.g. ALREADY_ASSIGNED, PAYOUT_IN_PROGRESS) and any extra fields
// (requiresAction, validStatuses) so pages can react to specific failures.
export type ApiError = Error & { code?: string; status?: number; body?: any };

async function parseError(res: Response): Promise<ApiError> {
  const body = await res.json().catch(() => ({ message: res.statusText }));
  const err = new Error(body.message || res.statusText) as ApiError;
  err.code = body.code;
  err.status = res.status;
  err.body = body;
  return err;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await rawRequest(path, options);
  return res.json();
}

// Authenticated fetch for binary responses (e.g. the KYC selfie). Returns a Blob.
async function requestBlob(path: string): Promise<Blob> {
  const res = await rawRequest(path, { headers: {} });
  return res.blob();
}

async function rawRequest(path: string, options: RequestInit = {}): Promise<Response> {
  const token = getToken();
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  if (res.status === 401) {
    const refreshToken = localStorage.getItem('refreshToken');
    if (refreshToken) {
      const refreshRes = await fetch(`${BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (refreshRes.ok) {
        const data = await refreshRes.json();
        localStorage.setItem('accessToken', data.data.accessToken);
        localStorage.setItem('refreshToken', data.data.refreshToken);
        const retryRes = await fetch(`${BASE_URL}${path}`, {
          ...options,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${data.data.accessToken}`,
            ...options.headers,
          },
        });
        if (!retryRes.ok) throw await parseError(retryRes);
        return retryRes;
      }
    }
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
    window.location.href = '/login';
    throw new Error('Unauthorized');
  }

  if (!res.ok) throw await parseError(res);

  return res;
}

type Params = Record<string, string | number | boolean | undefined | null>;
const json = (method: string, body?: object): RequestInit => ({
  method,
  ...(body ? { body: JSON.stringify(body) } : {}),
});

export const api = {
  // Auth
  login: (email: string, password: string) =>
    request<any>('/auth/login', json('POST', { email, password })),
  logout: () => request<any>('/auth/logout', json('POST')),
  me: () => request<any>('/auth/me'),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<any>('/auth/change-password', json('POST', { currentPassword, newPassword })),

  // Dashboard & analytics
  dashboard: (period?: string) => request<any>(`/admin/dashboard${qs({ period })}`),
  systemStats: () => request<any>('/admin/system/stats'),
  analytics: (params?: Params) => request<any>(`/admin/analytics${qs(params)}`),

  // Users — GET /admin/users/:id returns { user, stats, deliveries, payments, supportTickets }
  getUsers: (params?: Params) => request<any>(`/admin/users${qs(params)}`),
  getUserById: (id: string) => request<any>(`/admin/users/${id}`),
  updateUser: (id: string, body: object) => request<any>(`/admin/users/${id}`, json('PUT', body)),
  suspendUser: (id: string, suspend: boolean, reason?: string) =>
    request<any>(`/admin/users/${id}/suspend`, json('PUT', { suspend, reason })),
  deleteUser: (id: string, permanent = false) =>
    request<any>(`/admin/users/${id}`, json('DELETE', { permanent })),
  resetUserPassword: (id: string, newPassword: string) =>
    request<any>(`/admin/users/${id}/reset-password`, json('POST', { newPassword })),

  // Drivers — GET /admin/drivers/:id returns { driver, deliveries, earnings, recentActivity }
  getDrivers: (params?: Params) => request<any>(`/admin/drivers${qs(params)}`),
  getDriverById: (id: string) => request<any>(`/admin/drivers/${id}`),
  getDriversForAssignment: (params?: Params) => request<any>(`/admin/drivers/for-assignment${qs(params)}`),
  updateDriver: (id: string, body: object) => request<any>(`/admin/drivers/${id}`, json('PUT', body)),
  approveDriver: (id: string, approve: boolean, reason?: string) =>
    request<any>(`/admin/drivers/${id}/approve`, json('PUT', { approve, reason })),
  deleteDriver: (id: string, permanent = false) =>
    request<any>(`/admin/drivers/${id}`, json('DELETE', { permanent })),

  // Companies — GET /admin/companies/:id returns { company, drivers, deliveries, payments, admins }
  getCompanies: (params?: Params) => request<any>(`/admin/companies${qs(params)}`),
  getCompanyById: (id: string) => request<any>(`/admin/companies/${id}`),
  updateCompany: (id: string, body: object) => request<any>(`/admin/companies/${id}`, json('PUT', body)),
  approveCompany: (id: string, approve: boolean, reason?: string) =>
    request<any>(`/admin/companies/${id}/approve`, json('PUT', { approve, reason })),
  approveBankDetails: (id: string) => request<any>(`/admin/companies/${id}/bank-details/approve`, json('PUT')),
  deleteCompany: (id: string, permanent = false) =>
    request<any>(`/admin/companies/${id}`, json('DELETE', { permanent })),

  // Deliveries — GET /admin/deliveries/:id returns { delivery, payment, chatMessages, voiceCalls }
  getDeliveries: (params?: Params) => request<any>(`/admin/deliveries${qs(params)}`),
  getDeliveryById: (id: string) => request<any>(`/admin/deliveries/${id}`),
  updateDeliveryStatus: (id: string, status: string, reason?: string) =>
    request<any>(`/admin/deliveries/${id}/status`, json('PUT', { status, reason })),
  // reassign: true moves an `assigned` delivery to another rider (only before pickup).
  assignDriver: (deliveryId: string, driverId: string, reassign = false) =>
    request<any>(`/admin/deliveries/${deliveryId}/assign-driver`, json('PUT', { driverId, reassign })),
  // Cancelling is not done via the status endpoint: this route frees the rider and queues the refund.
  cancelDelivery: (id: string, reason: string) =>
    request<any>(`/deliveries/${id}/cancel`, json('POST', { reason })),
  deleteDelivery: (id: string, permanent = false, reason?: string) =>
    request<any>(`/admin/deliveries/${id}`, json('DELETE', { permanent, ...(reason ? { reason } : {}) })),

  // Rides (admin list lives under /rides, not /admin)
  getRides: (params?: Params) => request<any>(`/rides/admin/all${qs(params)}`),
  getRideById: (id: string) => request<any>(`/rides/${id}`),
  assignRide: (id: string, driverId: string, companyId?: string) =>
    request<any>(`/rides/${id}/assign`, json('POST', { driverId, ...(companyId ? { companyId } : {}) })),

  // Pay-on-Delivery orders (admin sees every order)
  getPODs: (params?: Params) => request<any>(`/pod${qs(params)}`),
  getPOD: (id: string) => request<any>(`/pod/${id}`),
  confirmPOD: (id: string) => request<any>(`/pod/${id}/confirm`, json('PATCH')),
  markPODReady: (id: string) => request<any>(`/pod/${id}/ready`, json('PATCH')),
  assignPODDriver: (id: string, driverId: string) => request<any>(`/pod/${id}/assign`, json('POST', { driverId })),
  rejectPOD: (id: string, reason: string) => request<any>(`/pod/${id}/reject`, json('POST', { reason })),
  settlePOD: (id: string, settlementAmount?: number, note?: string) =>
    request<any>(`/pod/${id}/settle`, json('PATCH', { settlementAmount, note })),
  cancelPOD: (id: string, reason: string) => request<any>(`/pod/${id}/cancel`, json('PATCH', { reason })),

  // Errands
  getErrands: (params?: Params) => request<any>(`/errands${qs(params)}`),
  getErrand: (id: string) => request<any>(`/errands/${id}`),
  // { reference, status, total, itemMoney, deliveryFee, itemMoneyStatus, payoutStatus, refund }
  getErrandPayment: (id: string) => request<any>(`/errands/${id}/payment`),
  assignErrandRider: (id: string, driverId: string) => request<any>(`/errands/${id}/assign`, json('POST', { driverId })),
  confirmErrand: (id: string) => request<any>(`/errands/${id}/confirm-completion`, json('PATCH')),
  cancelErrand: (id: string, reason: string) => request<any>(`/errands/${id}/cancel`, json('PATCH', { reason })),
  disputeErrand: (id: string, details: string) => request<any>(`/errands/${id}/dispute`, json('POST', { details })),

  // Payments
  getPayments: (params?: Params) => request<any>(`/admin/payments${qs(params)}`),
  getPaymentById: (id: string) => request<any>(`/admin/payments/${id}`),
  issueRefund: (id: string, reason: string, amount?: number, reference?: string) =>
    request<any>(`/admin/payments/${id}/refund`, json('POST', { reason, ...(amount ? { amount } : {}), ...(reference ? { reference } : {}) })),

  // Refund queue — Riderr never moves the money: refund in Flutterwave first, then record it here.
  getRefunds: (params?: Params) => request<any>(`/admin/refunds${qs(params)}`),
  // takeFromRiderBalance: refund a completed job whose earnings sit in the rider's balance (else 400 IN_RIDER_BALANCE).
  completeRefund: (paymentId: string, reference: string, note?: string, takeFromRiderBalance = false) =>
    request<any>(`/admin/refunds/${paymentId}/complete`, json('POST', {
      reference, ...(note ? { note } : {}), ...(takeFromRiderBalance ? { takeFromRiderBalance: true } : {}),
    })),

  // Ask Flutterwave about one payment now and apply the answer. Takes the payment's reference or any
  // of its checkoutRefs. 200 with data.status successful|pending (code AMOUNT_MISMATCH possible), 400 PAYMENT_FAILED.
  verifyPayment: (reference: string) => request<any>(`/payments/verify/${encodeURIComponent(reference)}`),

  // Rider payouts (Flutterwave transfers of in-app earnings)
  getPayouts: (params?: Params) => request<any>(`/admin/payouts${qs(params)}`),
  // Why withdrawals fail: tests the Flutterwave key (read-only balance lookup), IPs and recent failures
  getPayoutSetupCheck: () => request<any>('/admin/payouts/setup-check'),
  retryPayout: (paymentId: string, confirmedNotSent = false) =>
    request<any>(`/admin/payouts/${paymentId}/retry`, json('POST', confirmedNotSent ? { confirmedNotSent: true } : {})),

  // Commission owed by riders on cash jobs
  getCommissions: (params?: Params) => request<any>(`/admin/commissions${qs(params)}`),
  getCommission: (driverId: string) => request<any>(`/admin/commissions/${driverId}`),
  settleCommission: (driverId: string, amount: number, note: string) =>
    request<any>(`/admin/commissions/${driverId}/settle`, json('POST', { amount, note })),

  // Rider KYC (individual riders only)
  getKycApplications: (params?: Params) => request<any>(`/admin/kyc${qs(params)}`),
  getKyc: (driverId: string) => request<any>(`/admin/kyc/${driverId}`),
  getKycSelfie: (driverId: string) => requestBlob(`/admin/kyc/${driverId}/selfie`),
  // Uploaded documents are served behind auth at GET /api/documents/:id. Takes the url the API returns
  // ("/api/documents/…"); BASE_URL already ends in /api, so that prefix is dropped.
  getDocumentBlob: (url: string) => requestBlob(url.replace(/^\/api(?=\/)/, '')),
  // `vehicle` failed sends the rider back to re-upload their vehicle documents (they're told `note`).
  decideKycCheck: (driverId: string, check: 'nin' | 'face' | 'vehicle', status: 'passed' | 'failed', note: string) =>
    request<any>(`/admin/kyc/${driverId}/checks/${check}`, json('POST', { status, note })),
  approveKyc: (driverId: string, note?: string) =>
    request<any>(`/admin/kyc/${driverId}/approve`, json('POST', note ? { note } : {})),
  rejectKyc: (driverId: string, reason: string) =>
    request<any>(`/admin/kyc/${driverId}/reject`, json('POST', { reason })),
  reopenKyc: (driverId: string, note: string) =>
    request<any>(`/admin/kyc/${driverId}/reopen`, json('POST', { note })),

  // Bonuses: challenges, peak pay, referrals
  getIncentives: (params?: Params) => request<any>(`/admin/incentives${qs(params)}`),
  getIncentive: (id: string) => request<any>(`/admin/incentives/${id}`),
  createIncentive: (body: object) => request<any>('/admin/incentives', json('POST', body)),
  updateIncentive: (id: string, body: object) => request<any>(`/admin/incentives/${id}`, json('PATCH', body)),
  evaluateIncentives: () => request<any>('/admin/incentives/evaluate', json('POST')),
  getRiderRewards: (params?: Params) => request<any>(`/admin/rider-rewards${qs(params)}`),
  cancelRiderReward: (id: string, reason: string) =>
    request<any>(`/admin/rider-rewards/${id}/cancel`, json('POST', { reason })),
  // kind: earnings | bonus. status: processing | paid | failed | unsure
  getRiderWithdrawals: (params?: Params) => request<any>(`/admin/rider-withdrawals${qs(params)}`),
  // For an `unsure` withdrawal (or one stuck in processing over 10 min), after checking Flutterwave.
  // sent: true marks the jobs paid; false puts the money back in the rider's balance.
  resolveRiderWithdrawal: (id: string, sent: boolean) =>
    request<any>(`/admin/rider-withdrawals/${id}/resolve`, json('POST', { sent })),

  // Support tickets — admin CRUD under /admin, the message thread under /v1/support
  getSupportTickets: (params?: Params) => request<any>(`/admin/support-tickets${qs(params)}`),
  getSupportTicketById: (id: string) => request<any>(`/admin/support-tickets/${id}`),
  updateSupportTicket: (id: string, body: object) => request<any>(`/admin/support-tickets/${id}`, json('PUT', body)),
  getSupportTicketMessages: (ticketId: string) => request<any>(`/v1/support/tickets/${ticketId}/messages`),
  sendSupportTicketMessage: (ticketId: string, message: string) =>
    request<any>(`/v1/support/tickets/${ticketId}/messages`, json('POST', { message })),

  // Contact form submissions from the public website
  getContactMessages: (params?: Params) => request<any>(`/contact${qs(params)}`),
  updateContactStatus: (id: string, status: 'new' | 'read' | 'replied') =>
    request<any>(`/contact/${id}/status`, json('PATCH', { status })),

  // Notifications (admin inbox)
  getNotifications: (params?: Params) => request<any>(`/notifications${qs(params)}`),
  getUnreadNotificationCount: () => request<any>('/notifications/unread-count'),
  markNotificationRead: (id: string) => request<any>(`/notifications/${id}/read`, json('PUT')),
  markAllNotificationsRead: () => request<any>('/notifications/read-all', json('PUT')),
  deleteNotification: (id: string) => request<any>(`/notifications/${id}`, json('DELETE')),
  clearReadNotifications: () => request<any>('/notifications/clear-read', json('DELETE')),

  // Bulk notification sender — omitting both roles and userIds broadcasts to every active user
  sendBulkNotification: (body: { title: string; message: string; type: string; roles?: string[]; userIds?: string[] }) =>
    request<any>('/admin/notifications/bulk', json('POST', body)),

  // Export (always JSON — the backend ignores `format`)
  exportData: (dataType: 'users' | 'drivers' | 'deliveries' | 'payments', params?: Params) =>
    request<any>(`/admin/export/${dataType}${qs(params)}`),

  // Merchants (shops using the Merchant API). Rows keyed by `id`, each with `owed`.
  getPartners: (params?: Params) => request<any>(`/admin/partners${qs(params)}`),
  getPartnerById: (id: string) => request<any>(`/admin/partners/${id}`),
  approvePartner: (id: string, body: MerchantBillingBody & { note?: string }) =>
    request<any>(`/admin/partners/${id}/approve`, json('PATCH', body)),
  rejectPartner: (id: string, reason: string) => request<any>(`/admin/partners/${id}/reject`, json('PATCH', { reason })),
  suspendPartner: (id: string, reason: string) => request<any>(`/admin/partners/${id}/suspend`, json('PATCH', { reason })),
  activatePartner: (id: string, note?: string) => request<any>(`/admin/partners/${id}/activate`, json('PATCH', note ? { note } : {})),
  // Prepaid/postpaid, period, terms, credit limit. Returns the billing summary.
  setPartnerBilling: (id: string, body: MerchantBillingBody) => request<any>(`/admin/partners/${id}/billing`, json('PATCH', body)),
  getPartnerBillingSummary: () => request<any>('/admin/partners/billing/summary'),
  getPartnerLedger: (id: string, params?: Params) => request<any>(`/admin/partners/${id}/ledger${qs(params)}`),
  getPartnerPayments: (id: string, params?: Params) => request<any>(`/admin/partners/${id}/payments${qs(params)}`),
  addPartnerSettlement: (id: string, body: { amount: number; paymentReference?: string; paidAt?: string; note?: string }) =>
    request<any>(`/admin/partners/${id}/settlements`, json('POST', body)),
  addPartnerAdjustment: (id: string, body: { amount: number; note: string; deliveryId?: string }) =>
    request<any>(`/admin/partners/${id}/adjustments`, json('POST', body)),
  // Invoices (postpaid merchants)
  getMerchantInvoices: (params?: Params) => request<any>(`/admin/partners/invoices${qs(params)}`),
  getMerchantInvoice: (invoiceId: string) => request<any>(`/admin/partners/invoices/${invoiceId}`),
  getPartnerInvoices: (id: string, params?: Params) => request<any>(`/admin/partners/${id}/invoices${qs(params)}`),
  invoicePartnerNow: (id: string) => request<any>(`/admin/partners/${id}/invoices`, json('POST', {})),
  // Merchant delivery pricing (straight-line km)
  getMerchantPricing: () => request<any>('/admin/partners/pricing'),
  updateMerchantPricing: (body: Record<string, unknown>) => request<any>('/admin/partners/pricing', json('PATCH', body)),
  previewMerchantPricing: (params: { km: number; weight?: number; itemType?: string }) =>
    request<any>(`/admin/partners/pricing/preview${qs(params)}`),
  getPartnerWebhookEvents: (id: string, params?: Params) => request<any>(`/admin/partners/${id}/webhook-events${qs(params)}`),

  // Admin chat
  getChatConversations: (params?: Params) => request<any>(`/admin/chat/conversations${qs(params)}`),
  getChatAdminUnread: () => request<any>('/admin/chat/admin-unread'),
  getChatUserMessages: (userId: string, limit = 50, before?: string) =>
    request<any>(`/admin/chat/users/${userId}/messages${qs({ limit, before })}`),
  sendChatMessage: (userId: string, message: string) =>
    request<any>('/admin/chat/messages', json('POST', { userId, message })),
  markChatRead: (userId: string) => request<any>(`/admin/chat/users/${userId}/mark-read`, json('PUT')),
  deleteChatMessage: (messageId: string) => request<any>(`/admin/chat/messages/${messageId}`, json('DELETE')),
};
