import React, { useEffect, useMemo, useState } from 'react';
import { FileText, Heart, LogOut, MapPin, Package, Plus, Trash2, User } from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useStore } from '../context/StoreContext';
import { ProductCard } from '../components/ProductCard';
import { InvoiceModal } from '../components/InvoiceModal';
import { BANGLADESH_DISTRICTS, formatBDT, formatDateTime } from '../lib/formatters';
import type { Order, SavedAddress } from '../types/ecommerce';

type AccountTab = 'orders' | 'profile' | 'wishlist';

export const AccountPage: React.FC = () => {
  const {
    user,
    signInWithGoogle,
    logout,
    customerOrders,
    wishlistIds,
    products,
    route,
    navigate,
  } = useStore();

  const initialTab = useMemo<AccountTab>(() => {
    const p = new URLSearchParams(route.split('?')[1] || '');
    const t = p.get('tab');
    if (t === 'wishlist' || t === 'profile' || t === 'orders') return t;
    return 'orders';
  }, [route]);

  const [tab, setTab] = useState<AccountTab>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const [phone, setPhone] = useState('');
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [newLabel, setNewLabel] = useState('Home');
  const [newDistrict, setNewDistrict] = useState('Dhaka');
  const [newUpazila, setNewUpazila] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [profileMsg, setProfileMsg] = useState('');
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);

  useEffect(() => {
    if (!user) return;
    getDoc(doc(db, 'users', user.uid, 'private', 'info'))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data() as { phone?: string; savedAddresses?: SavedAddress[] };
          setPhone(data.phone || '');
          setSavedAddresses(Array.isArray(data.savedAddresses) ? data.savedAddresses : []);
        }
      })
      .catch((err) => handleFirestoreError(err, OperationType.GET, `users/${user.uid}/private/info`));
  }, [user]);

  const wishlistProducts = useMemo(
    () => products.filter((p) => wishlistIds.includes(p.id)),
    [products, wishlistIds]
  );

  const savePrivateInfo = async (nextPhone: string, nextAddresses: SavedAddress[]) => {
    if (!user || !user.emailVerified) return;
    try {
      await setDoc(doc(db, 'users', user.uid, 'private', 'info'), {
        uid: user.uid,
        email: user.email || '',
        phone: nextPhone.trim(),
        savedAddresses: nextAddresses.slice(0, 10),
        updatedAt: serverTimestamp(),
      });
      setProfileMsg('Profile and delivery addresses saved securely.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/private/info`);
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newAddress.trim() || !newUpazila.trim()) return;
    const next: SavedAddress = {
      id: `addr_${Date.now()}`,
      label: newLabel.trim() || 'Home',
      recipientName: user.displayName || 'Customer',
      mobile: phone,
      district: newDistrict,
      upazila: newUpazila.trim(),
      address: newAddress.trim(),
    };
    const updated = [...savedAddresses, next].slice(0, 10);
    setSavedAddresses(updated);
    setNewUpazila('');
    setNewAddress('');
    await savePrivateInfo(phone, updated);
  };

  const handleRemoveAddress = async (id: string) => {
    const updated = savedAddresses.filter((a) => a.id !== id);
    setSavedAddresses(updated);
    await savePrivateInfo(phone, updated);
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-8 py-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E5DEC9]">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#7A6332]">Customer Portal</p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#141414] mt-1">
            {user ? `Welcome, ${user.displayName || 'Guest'}` : 'Account & Wishlist'}
          </h1>
        </div>

        <div className="flex items-center gap-3">
          {user ? (
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-[#E5DEC9] rounded-lg text-xs font-medium hover:border-[#141414]"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => signInWithGoogle()}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#141414] text-white rounded-lg text-xs font-semibold hover:bg-[#2A2A2A]"
            >
              <User className="w-4 h-4 text-[#C6A25A]" />
              <span>Sign In with Google</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 mt-6 mb-8">
        {(
          [
            { id: 'orders', label: 'Order History', icon: Package },
            { id: 'wishlist', label: `Wishlist (${wishlistProducts.length})`, icon: Heart },
            { id: 'profile', label: 'Saved Addresses & Profile', icon: MapPin },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border transition-colors ${
                tab === item.id
                  ? 'bg-[#141414] text-white border-[#141414]'
                  : 'bg-white text-[#4A463E] border-[#E5DEC9] hover:border-[#141414]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {tab === 'wishlist' && (
        <section>
          {wishlistProducts.length === 0 ? (
            <div className="bg-white border border-[#E5DEC9] rounded-xl p-10 text-center">
              <h2 className="font-display text-2xl font-semibold">Your Wishlist Is Empty</h2>
              <p className="text-sm text-[#6B665C] mt-2 mb-5">
                Save your favorite winter jackets, knitwear, and accessories to revisit anytime.
              </p>
              <button
                type="button"
                onClick={() => navigate('/shop')}
                className="px-5 py-2.5 bg-[#141414] text-white text-xs font-semibold rounded-lg"
              >
                Explore Collection
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-6">
              {wishlistProducts.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'orders' && (
        <section>
          {!user ? (
            <div className="bg-white border border-[#E5DEC9] rounded-xl p-10 text-center max-w-xl mx-auto space-y-4">
              <h2 className="font-display text-2xl font-semibold">Sign In to View Order History</h2>
              <p className="text-sm text-[#6B665C]">
                Ordered as a guest? You can track any order immediately using your Order Number and Mobile
                Number—no account needed.
              </p>
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => signInWithGoogle()}
                  className="px-5 py-2.5 bg-[#141414] text-white text-xs font-semibold rounded-lg"
                >
                  Sign In with Google
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/track')}
                  className="px-5 py-2.5 bg-[#F3EFE6] text-[#141414] text-xs font-semibold rounded-lg"
                >
                  Track Guest Order
                </button>
              </div>
            </div>
          ) : customerOrders.length === 0 ? (
            <div className="bg-white border border-[#E5DEC9] rounded-xl p-10 text-center">
              <h2 className="font-display text-2xl font-semibold">No Orders Yet</h2>
              <p className="text-sm text-[#6B665C] mt-2 mb-5">
                Once you place an order while signed in, it appears here with live tracking and invoices.
              </p>
              <button
                type="button"
                onClick={() => navigate('/shop')}
                className="px-5 py-2.5 bg-[#141414] text-white text-xs font-semibold rounded-lg"
              >
                Start Shopping
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {customerOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="bg-white border border-[#E5DEC9] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-semibold text-sm">{ord.orderNumber}</span>
                      <span className="text-xs text-[#7A6332] font-medium">{ord.status}</span>
                    </div>
                    <p className="text-xs text-[#6B665C] mt-1">
                      {formatDateTime(ord.createdAt)} · {ord.items.length} item(s) · {ord.district} ·{' '}
                      <strong className="tabular-nums text-[#141414]">{formatBDT(ord.totalAmount)}</strong>
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setInvoiceOrder(ord)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg text-xs font-medium hover:border-[#141414]"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Invoice</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/track?order=${encodeURIComponent(ord.orderNumber)}`)}
                      className="px-4 py-2 bg-[#141414] text-white rounded-lg text-xs font-medium"
                    >
                      Track
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'profile' && (
        <section>
          {!user ? (
            <div className="bg-white border border-[#E5DEC9] rounded-xl p-10 text-center max-w-xl mx-auto">
              <p className="text-sm text-[#6B665C] mb-4">
                Sign in with Google to save your mobile number and Bangladesh delivery addresses for faster
                checkout.
              </p>
              <button
                type="button"
                onClick={() => signInWithGoogle()}
                className="px-5 py-2.5 bg-[#141414] text-white text-xs font-semibold rounded-lg"
              >
                Sign In with Google
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-5 bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-4">
                <h2 className="font-display text-2xl font-semibold">Contact Details</h2>
                <div className="text-xs space-y-1">
                  <p className="text-[#6B665C]">Account Email</p>
                  <p className="font-medium text-sm">{user.email}</p>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Primary Bangladesh Mobile</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="w-full px-3.5 py-2 text-sm border border-[#E5DEC9] rounded-lg"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => savePrivateInfo(phone, savedAddresses)}
                  className="px-5 py-2.5 bg-[#141414] text-white text-xs font-semibold rounded-lg"
                >
                  Save Contact Info
                </button>
                {profileMsg && <p className="text-xs text-[#166534]">{profileMsg}</p>}
              </div>

              <div className="lg:col-span-7 bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-5">
                <h2 className="font-display text-2xl font-semibold">Saved Delivery Addresses</h2>

                {savedAddresses.map((addr) => (
                  <div
                    key={addr.id}
                    className="p-4 rounded-lg bg-[#FAF8F4] border border-[#E5DEC9] flex items-start justify-between gap-4 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-sm text-[#141414]">{addr.label}</p>
                      <p className="text-[#4A463E] mt-1">
                        {addr.address}, {addr.upazila}, {addr.district}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveAddress(addr.id)}
                      aria-label="Remove address"
                      className="text-[#8A857B] hover:text-red-700 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}

                <form onSubmit={handleAddAddress} className="pt-4 border-t border-[#E5DEC9] space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#7A6332]">
                    Add New Address
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={newLabel}
                      onChange={(e) => setNewLabel(e.target.value)}
                      placeholder="Label (Home / Office)"
                      className="px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
                    />
                    <select
                      value={newDistrict}
                      onChange={(e) => setNewDistrict(e.target.value)}
                      className="px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg bg-white"
                    >
                      {BANGLADESH_DISTRICTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      required
                      value={newUpazila}
                      onChange={(e) => setNewUpazila(e.target.value)}
                      placeholder="Area / Upazila"
                      className="px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={newAddress}
                    onChange={(e) => setNewAddress(e.target.value)}
                    placeholder="Full street address, house & road"
                    className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#141414] text-white text-xs font-semibold rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Save Address</span>
                  </button>
                </form>
              </div>
            </div>
          )}
        </section>
      )}

      {invoiceOrder && <InvoiceModal order={invoiceOrder} onClose={() => setInvoiceOrder(null)} />}
    </main>
  );
};
