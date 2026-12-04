import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Edit3, Film, Images, Plus, Search, Star, Trash2, Upload, X } from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { uploadBrandAsset, uploadMultipleProductImages } from '../lib/storageUpload';
import { isSafeHttpUrl, parseVideoUrl } from '../lib/videoEmbed';
import { formatBDT, normalizeEnglishDigits, slugify } from '../lib/formatters';
import { useStore } from '../context/StoreContext';
import type { BannerSlide, Category, ParentCategoryGroup, Product } from '../types/ecommerce';

async function logAdminAudit(actorUid: string, actorEmail: string, action: string, targetCollection: string, targetId: string, summary: string) {
  const id = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  await setDoc(doc(db, 'auditLogs', id), {
    actorUid,
    actorEmail,
    action,
    targetCollection,
    targetId,
    summary: summary.slice(0, 500),
    createdAt: serverTimestamp(),
  });
}

function getCatalogErr(err: unknown, fallback: string): string {
  console.error('Catalog admin error:', err);
  return err instanceof Error && err.message ? err.message : fallback;
}

// ============================================================================
// 1. PRODUCT MANAGER
// ============================================================================
export const AdminProductsPanel: React.FC<{
  autoOpenNew?: boolean;
  onAutoOpenHandled?: () => void;
}> = ({ autoOpenNew, onAutoOpenHandled }) => {
  const {
    products,
    categories,
    subcategories,
    user,
    saveProductToCatalog,
    removeProductFromCatalog,
    removeAllProductsFromCatalog,
    syncStarterCatalog,
  } = useStore();
  const [editing, setEditing] = useState<Partial<Product> | null>(null);
  const [regularPriceInput, setRegularPriceInput] = useState('');
  const [discountPriceInput, setDiscountPriceInput] = useState('');
  const [stockInput, setStockInput] = useState('10');
  const [sizesInput, setSizesInput] = useState('S, M, L, XL');
  const [colorsInput, setColorsInput] = useState('Charcoal, Ivory');
  const [galleryImages, setGalleryImages] = useState<string[]>([]);
  const [imageUrlToAdd, setImageUrlToAdd] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [uploadingImages, setUploadingImages] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmEditDelete, setConfirmEditDelete] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [listNotice, setListNotice] = useState('');

  const openNew = () => {
    const defaultCat = categories[0];
    setErrorMsg('');
    setConfirmEditDelete(false);
    setConfirmDeleteId(null);
    setEditing({
      title: '',
      description: '',
      sku: `JB-${Math.floor(1000 + Math.random() * 9000)}`,
      categoryId: defaultCat?.id || 'cat-winter-collection',
      categoryName: defaultCat?.name || 'Winter Collection',
      subcategoryId: '',
      subcategoryName: '',
      videoUrl: '',
      regularPrice: 0,
      discountPrice: 0,
      stock: 10,
      isAvailable: true,
      isFeatured: true,
      isNewArrival: true,
      isBestSeller: false,
      isTrending: false,
      isFlashSale: false,
    });
    setRegularPriceInput('');
    setDiscountPriceInput('');
    setStockInput('10');
    setSizesInput('S, M, L, XL');
    setColorsInput('Charcoal, Ivory');
    setGalleryImages(['/src/assets/images/product_winter_parka_1796219897861.jpg']);
    setImageUrlToAdd('');
  };

  useEffect(() => {
    if (autoOpenNew) {
      openNew();
      onAutoOpenHandled?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenNew]);

  const openEdit = (p: Product) => {
    setErrorMsg('');
    setConfirmEditDelete(false);
    setConfirmDeleteId(null);
    setEditing(p);
    setRegularPriceInput(p.regularPrice > 0 ? String(p.regularPrice) : '');
    setDiscountPriceInput(p.discountPrice > 0 ? String(p.discountPrice) : '');
    setStockInput(String(p.stock ?? 0));
    setSizesInput(p.sizes.join(', '));
    setColorsInput(p.colors.join(', '));
    setGalleryImages(p.images && p.images.length > 0 ? p.images : []);
    setImageUrlToAdd('');
  };

  const handleMultiImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploadingImages(true);
    setErrorMsg('');
    try {
      const uploaded = await uploadMultipleProductImages(files);
      if (uploaded.length === 0) {
        setErrorMsg('Please select valid image files (JPG, PNG, WEBP).');
      } else {
        setGalleryImages((prev) => Array.from(new Set([...prev, ...uploaded])).slice(0, 10));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Image upload failed. Check Firebase Storage configuration.');
    } finally {
      setUploadingImages(false);
      e.target.value = '';
    }
  };

  const handleAddImageUrl = () => {
    const clean = imageUrlToAdd.trim();
    if (!clean) return;
    if (!isSafeHttpUrl(clean)) {
      setErrorMsg('Please enter a valid http/https or local asset image URL.');
      return;
    }
    setErrorMsg('');
    setGalleryImages((prev) => Array.from(new Set([...prev, clean])).slice(0, 10));
    setImageUrlToAdd('');
  };

  const setAsCoverImage = (idx: number) => {
    setGalleryImages((prev) => {
      if (idx <= 0 || idx >= prev.length) return prev;
      const picked = prev[idx];
      return [picked, ...prev.filter((_, i) => i !== idx)];
    });
  };

  const removeGalleryImage = (idx: number) => {
    setGalleryImages((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      setErrorMsg('Please select a valid video file (MP4, WebM, MOV).');
      return;
    }
    setUploadingVideo(true);
    setErrorMsg('');
    try {
      const url = await uploadBrandAsset(file, 'videos');
      setEditing((prev) => (prev ? { ...prev, videoUrl: url } : prev));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Video upload failed. You can also paste a YouTube or TikTok link.');
    } finally {
      setUploadingVideo(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !user) return;
    setSaving(true);
    setErrorMsg('');

    const rawVideo = (editing.videoUrl || '').trim();
    if (rawVideo && !isSafeHttpUrl(rawVideo)) {
      setErrorMsg('Please enter a valid https:// video URL or upload a video from your gallery.');
      setSaving(false);
      return;
    }

    const catObj = categories.find((c) => c.id === editing.categoryId);
    const subObj = subcategories.find((s) => s.id === editing.subcategoryId);
    const cleanTitle = (editing.title || '').trim().slice(0, 160);
    const cleanSku = (editing.sku || 'JB-001').trim().toUpperCase().slice(0, 64);
    const cleanDesc = ((editing.description || '').trim() || 'Crafted by JOY & BITHI.').slice(0, 4000);
    if (cleanTitle.length < 2) {
      setErrorMsg('Product title must be at least 2 characters.');
      setSaving(false);
      return;
    }
    if (cleanSku.length < 2) {
      setErrorMsg('Product SKU must be at least 2 characters.');
      setSaving(false);
      return;
    }

    const titleSlug = slugify(cleanTitle).slice(0, 160).replace(/^-|-$/g, '');
    const id = editing.id || `prod_${titleSlug || 'item'}_${Date.now().toString(36)}`;
    const fallbackSlug = id.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 180).replace(/^-|-$/g, '') || 'product-item';
    const slug = titleSlug.length >= 2 ? titleSlug : fallbackSlug;
    const images = galleryImages.filter((url) => isSafeHttpUrl(url)).slice(0, 10);
    const sizes = sizesInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);
    const colors = colorsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);
    const safeCategoryId =
      (editing.categoryId || catObj?.id || 'cat-winter-collection').replace(/[^a-zA-Z0-9_-]/g, '') ||
      'cat-winter-collection';

    const parsedRegular = Math.max(0, Number(normalizeEnglishDigits(regularPriceInput) || 0));
    const parsedDiscount = Math.max(0, Number(normalizeEnglishDigits(discountPriceInput) || 0));
    const parsedStock = Math.max(0, Math.floor(Number(normalizeEnglishDigits(stockInput) || 0)));

    if (!regularPriceInput.trim() || parsedRegular <= 0) {
      setErrorMsg('Please enter a valid Regular Price in English digits (e.g. 1500).');
      setSaving(false);
      return;
    }

    const payload = {
      title: cleanTitle,
      slug,
      description: cleanDesc,
      sku: cleanSku,
      categoryId: safeCategoryId.slice(0, 128),
      categoryName: (catObj?.name || editing.categoryName || 'Winter Collection').trim().slice(0, 80) || 'Winter Collection',
      subcategoryId: (subObj?.id || '').slice(0, 128),
      subcategoryName: (subObj?.name || '').slice(0, 80),
      regularPrice: parsedRegular,
      discountPrice: parsedDiscount,
      stock: parsedStock,
      images: images.length > 0 ? images : ['/src/assets/images/product_winter_parka_1796219897861.jpg'],
      videoUrl: rawVideo.slice(0, 1000),
      sizes,
      colors,
      specifications: (editing.specifications || []).slice(0, 15),
      isAvailable: editing.isAvailable !== false,
      isFeatured: Boolean(editing.isFeatured),
      isNewArrival: Boolean(editing.isNewArrival),
      isBestSeller: Boolean(editing.isBestSeller),
      isTrending: Boolean(editing.isTrending),
      isFlashSale: Boolean(editing.isFlashSale),
      ratingAvg: editing.ratingAvg ?? 4.9,
      ratingCount: editing.ratingCount ?? 0,
      soldCount: editing.soldCount ?? 0,
      ...(editing.createdAt ? { createdAt: editing.createdAt } : {}),
    };

    try {
      await saveProductToCatalog(id, payload, !editing.id);
      setEditing(null);
      setConfirmEditDelete(false);
      setListNotice(`Saved product "${payload.title}".`);
    } catch (err) {
      setErrorMsg(getCatalogErr(err, 'Unable to save product. Check required fields and permissions.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: Product) => {
    if (!user || deletingId) return;
    setListNotice('');
    setErrorMsg('');
    setDeletingId(p.id);
    try {
      await removeProductFromCatalog(p);
      if (editing?.id === p.id) {
        setEditing(null);
      }
      setConfirmDeleteId(null);
      setConfirmEditDelete(false);
      setListNotice(`Removed "${p.title}" from catalog.`);
    } catch (err) {
      setErrorMsg(getCatalogErr(err, 'Unable to delete product. Check your admin permissions.'));
    } finally {
      setDeletingId(null);
    }
  };

  const handleRestoreStarter = async () => {
    setRestoring(true);
    setErrorMsg('');
    setListNotice('');
    try {
      const added = await syncStarterCatalog();
      setListNotice(added > 0 ? `Restored ${added} starter catalog items.` : 'All starter items are already live.');
    } catch (err) {
      setErrorMsg(getCatalogErr(err, 'Unable to restore starter products.'));
    } finally {
      setRestoring(false);
    }
  };

  const handleClearAll = async () => {
    if (!user || clearingAll) return;
    setListNotice('');
    setErrorMsg('');
    setClearingAll(true);
    try {
      const removedCount = await removeAllProductsFromCatalog();
      setEditing(null);
      setConfirmClearAll(false);
      setConfirmDeleteId(null);
      setConfirmEditDelete(false);
      setListNotice(
        removedCount > 0
          ? `Removed all ${removedCount} products from catalog.`
          : 'Product catalog cleared.'
      );
    } catch (err) {
      setErrorMsg(getCatalogErr(err, 'Unable to clear products. Check your admin permissions.'));
    } finally {
      setClearingAll(false);
    }
  };

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
    );
  }, [products, productSearch]);

  const parsedEditingVideo = editing?.videoUrl ? parseVideoUrl(editing.videoUrl) : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold">Products &amp; Inventory</h2>
          <p className="text-xs text-[#6B665C]">{products.length} products in catalog</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {products.length > 0 &&
            (confirmClearAll ? (
              <>
                <button
                  type="button"
                  disabled={clearingAll}
                  onClick={handleClearAll}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-red-700 text-white text-xs font-semibold rounded-lg disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{clearingAll ? 'Removing All...' : `Confirm Remove All (${products.length})`}</span>
                </button>
                <button
                  type="button"
                  disabled={clearingAll}
                  onClick={() => setConfirmClearAll(false)}
                  className="px-3 py-2 bg-[#F3EFE6] text-xs font-medium rounded-lg"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold rounded-lg hover:bg-red-100"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove All</span>
              </button>
            ))}
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#141414] text-white text-xs font-semibold rounded-lg"
          >
            <Plus className="w-4 h-4 text-[#C6A25A]" />
            <span>Add Product</span>
          </button>
        </div>
      </div>

      {listNotice && (
        <div className="px-4 py-2.5 rounded-lg bg-[#F3EFE6] border border-[#E5DEC9] text-xs text-[#166534] font-medium">
          {listNotice}
        </div>
      )}
      {!editing && errorMsg && (
        <div className="px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
          {errorMsg}
        </div>
      )}

      {editing && (
        <form onSubmit={handleSave} className="bg-white border border-[#E5DEC9] rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-xl font-semibold">
              {editing.id ? `Edit: ${editing.title}` : 'Add New Product'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setConfirmEditDelete(false);
              }}
              className="p-1.5 text-[#6B665C] hover:text-[#141414] rounded-lg"
              aria-label="Close form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {errorMsg && <p className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">{errorMsg}</p>}

          {/* Essential Fields First */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2 lg:col-span-2">
              <label className="block text-xs font-medium mb-1">Product Title (প্রোডাক্টের নাম) *</label>
              <input
                type="text"
                required
                minLength={2}
                value={editing.title || ''}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                placeholder="e.g. Premium Cotton Panjabi"
                className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Category *</label>
              <select
                value={editing.categoryId || ''}
                onChange={(e) => setEditing({ ...editing, categoryId: e.target.value, subcategoryId: '' })}
                className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg bg-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Regular Price (৳ BDT) *</label>
              <input
                type="text"
                inputMode="numeric"
                lang="en"
                dir="ltr"
                required
                value={regularPriceInput}
                onChange={(e) => setRegularPriceInput(normalizeEnglishDigits(e.target.value))}
                placeholder="e.g. 1500"
                className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg tabular-nums font-medium"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Discount Price (৳ Optional)</label>
              <input
                type="text"
                inputMode="numeric"
                lang="en"
                dir="ltr"
                value={discountPriceInput}
                onChange={(e) => setDiscountPriceInput(normalizeEnglishDigits(e.target.value))}
                placeholder="Leave blank if no offer"
                className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Stock Quantity *</label>
              <input
                type="text"
                inputMode="numeric"
                lang="en"
                dir="ltr"
                required
                value={stockInput}
                onChange={(e) => setStockInput(normalizeEnglishDigits(e.target.value))}
                placeholder="e.g. 20"
                className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Description *</label>
            <textarea
              rows={2}
              required
              value={editing.description || ''}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              placeholder="Write short details about fabric, fit, and quality..."
              className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg"
            />
          </div>

          {/* Multi-Image Direct Device Gallery Uploader */}
          <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#E5DEC9] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#141414] flex items-center gap-1.5">
                  <Images className="w-4 h-4 text-[#C6A25A]" />
                  <span>Product Photo Gallery ({galleryImages.length}/10)</span>
                </p>
                <p className="text-[11px] text-[#6B665C]">
                  Select multiple photos at once directly from your phone/computer gallery or add links.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#141414] text-white rounded-lg cursor-pointer hover:bg-[#2A2A2A]">
                <Upload className="w-3.5 h-3.5 text-[#C6A25A]" />
                <span>{uploadingImages ? 'Uploading Photos...' : 'Upload Multiple Photos'}</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleMultiImageUpload}
                  className="hidden"
                />
              </label>
            </div>

            {galleryImages.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3">
                {galleryImages.map((imgUrl, idx) => (
                  <div
                    key={`${imgUrl}-${idx}`}
                    className="relative group bg-white border border-[#E5DEC9] rounded-lg overflow-hidden"
                  >
                    <img
                      src={imgUrl}
                      alt={`Product gallery ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full aspect-square object-cover"
                    />
                    {idx === 0 && (
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#141414]/85 text-[#C6A25A] text-[10px] font-semibold">
                        Cover
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => removeGalleryImage(idx)}
                      title="Remove photo"
                      className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/70 text-white hover:bg-red-700"
                    >
                      <X className="w-3 h-3" />
                    </button>
                    {idx > 0 && (
                      <button
                        type="button"
                        onClick={() => setAsCoverImage(idx)}
                        className="w-full py-1 text-[10px] font-medium bg-[#FAF8F4] border-t border-[#E5DEC9] hover:bg-[#EFE9DC] flex items-center justify-center gap-1"
                      >
                        <Star className="w-2.5 h-2.5 text-[#C6A25A]" />
                        <span>Set Cover</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <input
                type="text"
                value={imageUrlToAdd}
                onChange={(e) => setImageUrlToAdd(e.target.value)}
                placeholder="Or paste an image URL (https://...) and click Add"
                className="flex-1 px-3 py-1.5 text-xs bg-white border border-[#E5DEC9] rounded-lg font-mono"
              />
              <button
                type="button"
                onClick={handleAddImageUrl}
                className="px-3.5 py-1.5 text-xs font-semibold bg-white border border-[#E5DEC9] rounded-lg hover:border-[#141414]"
              >
                Add URL
              </button>
            </div>
          </div>

          {/* Optional Extras (Collapsed by default to keep form quick & simple) */}
          <details className="p-4 rounded-xl bg-[#FAF8F4] border border-[#E5DEC9]">
            <summary className="text-xs font-semibold text-[#141414] cursor-pointer select-none">
              More Options: SKU, Sizes, Colors, Video &amp; Store Badges (Optional)
            </summary>
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">SKU *</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={editing.sku || ''}
                    onChange={(e) => setEditing({ ...editing, sku: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-[#E5DEC9] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Subcategory</label>
                  <select
                    value={editing.subcategoryId || ''}
                    onChange={(e) => setEditing({ ...editing, subcategoryId: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg bg-white"
                  >
                    <option value="">None</option>
                    {subcategories
                      .filter((s) => s.categoryId === editing.categoryId)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Sizes (comma separated)</label>
                  <input
                    type="text"
                    value={sizesInput}
                    onChange={(e) => setSizesInput(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#E5DEC9] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Colors (comma separated)</label>
                  <input
                    type="text"
                    value={colorsInput}
                    onChange={(e) => setColorsInput(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#E5DEC9] rounded-lg"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-white border border-[#E5DEC9] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#141414] flex items-center gap-1.5">
                    <Film className="w-4 h-4 text-[#C6A25A]" />
                    <span>Showcase Video (Optional)</span>
                  </p>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#FAF8F4] border border-[#E5DEC9] text-[#141414] rounded-lg cursor-pointer hover:border-[#141414]">
                    <Upload className="w-3.5 h-3.5 text-[#C6A25A]" />
                    <span>{uploadingVideo ? 'Uploading...' : 'Upload Video'}</span>
                    <input
                      type="file"
                      accept="video/*"
                      onChange={handleVideoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
                <div className="flex gap-2 items-center">
                  <input
                    type="text"
                    value={editing.videoUrl || ''}
                    onChange={(e) => setEditing({ ...editing, videoUrl: e.target.value })}
                    placeholder="https://youtube.com/... or TikTok link (optional)"
                    className="flex-1 px-3 py-1.5 text-xs bg-white border border-[#E5DEC9] rounded-lg font-mono"
                  />
                  {editing.videoUrl && (
                    <button
                      type="button"
                      onClick={() => setEditing({ ...editing, videoUrl: '' })}
                      className="px-3 py-1.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {parsedEditingVideo && parsedEditingVideo.kind !== 'invalid' && (
                  <p className="text-[11px] text-[#166534] font-medium">
                    Detected source: {parsedEditingVideo.platform}
                  </p>
                )}
                {parsedEditingVideo?.kind === 'invalid' && (
                  <p className="text-[11px] text-red-700">Invalid video URL. Please enter a valid https:// video link.</p>
                )}
              </div>

              <div className="flex flex-wrap gap-4 text-xs">
                {(
                  [
                    ['isAvailable', 'Available for Sale'],
                    ['isFeatured', 'Featured'],
                    ['isNewArrival', 'New Arrival'],
                    ['isBestSeller', 'Best Seller'],
                    ['isTrending', 'Trending'],
                    ['isFlashSale', 'Flash Sale'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editing[key])}
                      onChange={(e) => setEditing({ ...editing, [key]: e.target.checked })}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>
          </details>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={saving || uploadingImages || uploadingVideo || Boolean(deletingId)}
                className="px-5 py-2 bg-[#141414] text-white text-xs font-semibold rounded-lg disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Product'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setConfirmEditDelete(false);
                }}
                className="px-4 py-2 bg-[#F3EFE6] text-xs font-medium rounded-lg"
              >
                Cancel
              </button>
            </div>

            {editing.id && (
              <div className="flex items-center gap-2">
                {confirmEditDelete ? (
                  <>
                    <button
                      type="button"
                      disabled={deletingId === editing.id}
                      onClick={() => handleDelete(editing as Product)}
                      className="px-3.5 py-2 bg-red-700 text-white text-xs font-semibold rounded-lg disabled:opacity-50"
                    >
                      {deletingId === editing.id ? 'Removing...' : 'Confirm Remove'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmEditDelete(false)}
                      className="px-3 py-2 bg-[#F3EFE6] text-xs font-medium rounded-lg"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmEditDelete(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-red-50 text-red-700 border border-red-200 text-xs font-semibold rounded-lg hover:bg-red-100"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove Product</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </form>
      )}

      {products.length === 0 ? (
        <div className="bg-white border border-[#E5DEC9] rounded-xl p-8 text-center space-y-4">
          <p className="text-sm font-semibold text-[#141414]">No products in your catalog</p>
          <p className="text-xs text-[#6B665C]">
            Add a new product or restore the starter Bangladesh catalog items anytime.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#141414] text-white text-xs font-semibold rounded-lg"
            >
              <Plus className="w-4 h-4 text-[#C6A25A]" />
              <span>Add Product</span>
            </button>
            <button
              type="button"
              disabled={restoring}
              onClick={handleRestoreStarter}
              className="px-4 py-2 bg-[#FAF8F4] border border-[#E5DEC9] text-xs font-semibold rounded-lg hover:border-[#141414] disabled:opacity-50"
            >
              {restoring ? 'Restoring...' : 'Restore Starter Products'}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="relative">
            <Search className="w-4 h-4 text-[#7A6332] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
              placeholder="Search products by name, SKU, or category..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#E5DEC9] rounded-lg"
            />
          </div>

          {/* Mobile Product Cards (360px friendly, visible Edit & Remove actions without horizontal scrolling) */}
          <div className="md:hidden space-y-3">
            {filteredProducts.map((p) => (
              <div key={p.id} className="bg-white border border-[#E5DEC9] rounded-xl p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <img
                    src={p.images[0]}
                    alt={p.title}
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 object-cover rounded-lg bg-[#F2EDE2] shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-sm text-[#141414] leading-snug">{p.title}</p>
                    <p className="text-[11px] font-mono text-[#7A6332] mt-0.5">
                      {p.sku} · {p.categoryName}
                    </p>
                    <div className="flex items-center justify-between gap-2 mt-1.5 text-xs tabular-nums">
                      <span className="font-semibold text-[#141414]">
                        {formatBDT(p.discountPrice > 0 ? p.discountPrice : p.regularPrice)}
                      </span>
                      <span className={`font-semibold ${p.stock <= 5 ? 'text-red-700' : 'text-[#524E46]'}`}>
                        Stock: {p.stock}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-[#F2EDE2]">
                  {confirmDeleteId === p.id ? (
                    <>
                      <button
                        type="button"
                        disabled={deletingId === p.id}
                        onClick={() => handleDelete(p)}
                        className="flex-1 py-2 px-3 bg-red-700 text-white text-xs font-semibold rounded-lg disabled:opacity-50"
                      >
                        {deletingId === p.id ? 'Removing...' : 'Confirm Remove'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="py-2 px-3 bg-[#F3EFE6] text-xs font-medium rounded-lg"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg text-xs font-semibold hover:border-[#141414]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(p.id)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs font-semibold hover:bg-red-100"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Product Table */}
          <div className="hidden md:block bg-white border border-[#E5DEC9] rounded-xl overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-[#E5DEC9] bg-[#FAF8F4] text-[#7A6332]">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">SKU</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Price</th>
                  <th className="py-3 px-4 text-right">Stock</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2EDE2]">
                {filteredProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-[#FAF8F4]/70">
                    <td className="py-3 px-4 flex items-center gap-3">
                      <img
                        src={p.images[0]}
                        alt={p.title}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 object-cover rounded bg-[#F2EDE2] shrink-0"
                      />
                      <div>
                        <p className="font-semibold text-[#141414]">{p.title}</p>
                        <p className="text-[11px] text-[#6B665C]">
                          {p.isAvailable ? 'Active' : 'Hidden'} · {p.images.length} photos
                          {p.videoUrl ? ' · Video' : ''}
                          {p.isFlashSale ? ' · Flash Sale' : ''}
                        </p>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono">{p.sku}</td>
                    <td className="py-3 px-4">{p.categoryName}</td>
                    <td className="py-3 px-4 text-right font-semibold">
                      {formatBDT(p.discountPrice > 0 ? p.discountPrice : p.regularPrice)}
                    </td>
                    <td className={`py-3 px-4 text-right font-semibold ${p.stock <= 5 ? 'text-red-700' : ''}`}>
                      {p.stock}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {confirmDeleteId === p.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deletingId === p.id}
                            onClick={() => handleDelete(p)}
                            className="px-2.5 py-1 bg-red-700 text-white rounded font-semibold disabled:opacity-50"
                          >
                            {deletingId === p.id ? 'Removing...' : 'Confirm Remove'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 bg-[#F3EFE6] rounded"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            aria-label="Edit product"
                            className="p-1.5 hover:bg-[#EFE9DC] rounded"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(p.id)}
                            aria-label="Delete product"
                            className="inline-flex items-center gap-1 px-2 py-1 hover:bg-red-50 text-red-700 rounded font-medium"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};

// ============================================================================
// 2. DYNAMIC CATEGORY & SUBCATEGORY MANAGER
// ============================================================================
export const AdminCategoriesPanel: React.FC = () => {
  const { categories, subcategories, user, saveCategoryToCatalog, removeCategoryFromCatalog } = useStore();
  const [editingCat, setEditingCat] = useState<Partial<Category> | null>(null);
  const [subName, setSubName] = useState('');
  const [subCatId, setSubCatId] = useState(categories[0]?.id || '');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [catError, setCatError] = useState('');
  const [catNotice, setCatNotice] = useState('');

  useEffect(() => {
    if (!subCatId && categories[0]?.id) {
      setSubCatId(categories[0].id);
    } else if (subCatId && categories.length > 0 && !categories.some((c) => c.id === subCatId)) {
      setSubCatId(categories[0].id);
    }
  }, [categories, subCatId]);

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCat || !user) return;
    setCatError('');
    setCatNotice('');
    const nameSlug = slugify(editingCat.name || '');
    const id = editingCat.id || `cat_${nameSlug || 'custom'}_${Date.now().toString(36)}`;
    const safeSlug = nameSlug || id.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const payload = {
      name: (editingCat.name || '').trim(),
      slug: safeSlug,
      parentGroup: (editingCat.parentGroup || 'Custom Collection').trim() as ParentCategoryGroup,
      description: (editingCat.description || '').trim(),
      imageUrl: (editingCat.imageUrl || '').trim(),
      bannerUrl: (editingCat.bannerUrl || '').trim(),
      sortOrder: Number(editingCat.sortOrder ?? categories.length + 1),
      isActive: editingCat.isActive !== false,
      ...(editingCat.createdAt ? { createdAt: editingCat.createdAt } : {}),
    };
    try {
      await saveCategoryToCatalog(id, payload, !editingCat.id);
      setEditingCat(null);
      setCatNotice(`Saved category "${payload.name}".`);
    } catch (err) {
      setCatError(getCatalogErr(err, 'Unable to save category.'));
    }
  };

  const handleDeleteCategory = async (cat: Category) => {
    if (!user || deletingId) return;
    setCatError('');
    setCatNotice('');
    setDeletingId(cat.id);
    try {
      await removeCategoryFromCatalog(cat);
      setConfirmDeleteId(null);
      setCatNotice(`Deleted category "${cat.name}".`);
    } catch (err) {
      setCatError(getCatalogErr(err, 'Unable to delete category.'));
    } finally {
      setDeletingId(null);
    }
  };

  const handleAddSubcategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !subName.trim() || !subCatId) return;
    setCatError('');
    setCatNotice('');
    const subSlug = slugify(subName);
    const id = `sub_${subSlug || 'item'}_${Date.now().toString(36)}`;
    const safeSlug = subSlug || id.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    try {
      // Ensure parent category doc exists in Firestore before subcategory creation (required by firestore.rules)
      const parentRef = doc(db, 'categories', subCatId);
      const parentSnap = await getDoc(parentRef);
      if (!parentSnap.exists()) {
        const parentObj = categories.find((c) => c.id === subCatId);
        if (parentObj) {
          await saveCategoryToCatalog(
            subCatId,
            {
              name: parentObj.name,
              slug: parentObj.slug,
              parentGroup: parentObj.parentGroup,
              description: parentObj.description || '',
              imageUrl: parentObj.imageUrl || '',
              bannerUrl: parentObj.bannerUrl || '',
              sortOrder: Number(parentObj.sortOrder ?? 1),
              isActive: parentObj.isActive !== false,
            },
            false
          );
        }
      }

      await setDoc(doc(db, 'subcategories', id), {
        categoryId: subCatId,
        name: subName.trim(),
        slug: safeSlug,
        sortOrder: subcategories.filter((s) => s.categoryId === subCatId).length + 1,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAdminAudit(user.uid, user.email || '', 'CREATE_SUBCATEGORY', 'subcategories', id, `Added subcategory "${subName.trim()}"`);
      setCatNotice(`Added subcategory "${subName.trim()}".`);
      setSubName('');
    } catch (err) {
      setCatError(getCatalogErr(err, 'Unable to add subcategory.'));
    }
  };

  const uploadCategoryImage = async (file: File, field: 'imageUrl' | 'bannerUrl') => {
    setCatError('');
    try {
      const url = await uploadBrandAsset(file, 'categories');
      setEditingCat((prev) => (prev ? { ...prev, [field]: url } : prev));
    } catch (err) {
      setCatError(err instanceof Error ? err.message : 'Upload failed.');
    }
  };

  const existingGroups = Array.from(
    new Set([
      'Winter Collection',
      "Men's Fashion",
      "Women's Fashion",
      'Other Categories',
      'Watches & Wallets',
      ...categories.map((c) => c.parentGroup).filter(Boolean),
    ])
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-2xl font-semibold">Dynamic Categories &amp; Subcategories</h2>
          <p className="text-xs text-[#6B665C]">
            Create any custom category or group name freely — changes reflect live across the storefront.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setCatError('');
            setEditingCat({
              name: '',
              parentGroup: 'Custom Collection',
              description: '',
              imageUrl: '',
              bannerUrl: '',
              sortOrder: categories.length + 1,
              isActive: true,
            });
          }}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#141414] text-white text-xs font-semibold rounded-lg"
        >
          <Plus className="w-4 h-4 text-[#C6A25A]" />
          <span>New Category</span>
        </button>
      </div>

      {catNotice && (
        <div className="px-4 py-2.5 rounded-lg bg-[#F3EFE6] border border-[#E5DEC9] text-xs text-[#166534] font-medium">
          {catNotice}
        </div>
      )}
      {!editingCat && catError && (
        <div className="px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
          {catError}
        </div>
      )}

      {editingCat && (
        <form onSubmit={handleSaveCategory} className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-4">
          {catError && <p className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">{catError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Category Name *</label>
              <input
                type="text"
                required
                value={editingCat.name || ''}
                onChange={(e) => setEditingCat({ ...editingCat, name: e.target.value })}
                placeholder="e.g. Wallets, Eid Collection, Jackets"
                className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Parent Group (Custom or Preset) *</label>
              <input
                type="text"
                required
                list="jb-category-groups"
                value={editingCat.parentGroup || ''}
                onChange={(e) => setEditingCat({ ...editingCat, parentGroup: e.target.value })}
                placeholder="Type any custom group name..."
                className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg bg-white"
              />
              <datalist id="jb-category-groups">
                {existingGroups.map((grp) => (
                  <option key={grp} value={grp} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Sort Order</label>
              <input
                type="text"
                inputMode="numeric"
                lang="en"
                dir="ltr"
                value={editingCat.sortOrder ? String(editingCat.sortOrder) : ''}
                onChange={(e) => {
                  const clean = normalizeEnglishDigits(e.target.value);
                  setEditingCat({ ...editingCat, sortOrder: clean ? Number(clean) : 0 });
                }}
                placeholder="1"
                className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Category Card Image URL or Upload</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={editingCat.imageUrl || ''}
                  onChange={(e) => setEditingCat({ ...editingCat, imageUrl: e.target.value })}
                  className="flex-1 px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
                />
                <label className="px-3 py-2 text-xs bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg cursor-pointer">
                  Upload
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => e.target.files?.[0] && uploadCategoryImage(e.target.files[0], 'imageUrl')}
                  />
                </label>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Category Banner Image URL or Upload</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={editingCat.bannerUrl || ''}
                  onChange={(e) => setEditingCat({ ...editingCat, bannerUrl: e.target.value })}
                  className="flex-1 px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
                />
                <label className="px-3 py-2 text-xs bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg cursor-pointer">
                  Upload
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => e.target.files?.[0] && uploadCategoryImage(e.target.files[0], 'bannerUrl')}
                  />
                </label>
              </div>
            </div>
          </div>

          <textarea
            rows={2}
            value={editingCat.description || ''}
            onChange={(e) => setEditingCat({ ...editingCat, description: e.target.value })}
            placeholder="Category description..."
            className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg"
          />

          <label className="inline-flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={editingCat.isActive !== false}
              onChange={(e) => setEditingCat({ ...editingCat, isActive: e.target.checked })}
            />
            <span>Active on storefront</span>
          </label>

          <div className="flex gap-3">
            <button type="submit" className="px-5 py-2 bg-[#141414] text-white text-xs font-semibold rounded-lg">
              Save Category
            </button>
            <button
              type="button"
              onClick={() => setEditingCat(null)}
              className="px-4 py-2 bg-[#F3EFE6] text-xs rounded-lg"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Categories List (Mobile Cards + Desktop Table) */}
      <div className="md:hidden space-y-3">
        {categories.map((cat) => {
          const subs = subcategories.filter((s) => s.categoryId === cat.id);
          return (
            <div key={cat.id} className="bg-white border border-[#E5DEC9] rounded-xl p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-sm text-[#141414]">{cat.name}</p>
                  <p className="text-[11px] text-[#6B665C]">
                    #{cat.sortOrder} · {cat.parentGroup} · {subs.length} subcategories
                  </p>
                </div>
                <span className="text-[11px] font-medium text-[#7A6332]">
                  {cat.isActive ? 'Visible' : 'Hidden'}
                </span>
              </div>
              <div className="flex items-center gap-2 pt-2 border-t border-[#F2EDE2]">
                {confirmDeleteId === cat.id ? (
                  <>
                    <button
                      type="button"
                      disabled={deletingId === cat.id}
                      onClick={() => handleDeleteCategory(cat)}
                      className="flex-1 py-1.5 px-3 bg-red-700 text-white text-xs font-semibold rounded-lg disabled:opacity-50"
                    >
                      {deletingId === cat.id ? 'Removing...' : 'Confirm Remove'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="py-1.5 px-3 bg-[#F3EFE6] text-xs font-medium rounded-lg"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setEditingCat(cat)}
                      className="flex-1 py-1.5 px-3 bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg text-xs font-semibold"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(cat.id)}
                      className="flex-1 py-1.5 px-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs font-semibold"
                    >
                      Remove
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="hidden md:block bg-white border border-[#E5DEC9] rounded-xl overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="border-b border-[#E5DEC9] bg-[#FAF8F4] text-[#7A6332]">
              <th className="py-3 px-4">Order</th>
              <th className="py-3 px-4">Category</th>
              <th className="py-3 px-4">Group</th>
              <th className="py-3 px-4">Subcategories</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F2EDE2]">
            {categories.map((cat) => {
              const subs = subcategories.filter((s) => s.categoryId === cat.id);
              return (
                <tr key={cat.id}>
                  <td className="py-3 px-4 tabular-nums">{cat.sortOrder}</td>
                  <td className="py-3 px-4 font-semibold">{cat.name}</td>
                  <td className="py-3 px-4">{cat.parentGroup}</td>
                  <td className="py-3 px-4 text-[#6B665C]">{subs.length} items</td>
                  <td className="py-3 px-4">{cat.isActive ? 'Visible' : 'Hidden'}</td>
                  <td className="py-3 px-4 text-right">
                    {confirmDeleteId === cat.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={deletingId === cat.id}
                          onClick={() => handleDeleteCategory(cat)}
                          className="px-2.5 py-1 bg-red-700 text-white rounded font-semibold disabled:opacity-50"
                        >
                          {deletingId === cat.id ? 'Removing...' : 'Confirm Remove'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 bg-[#F3EFE6] rounded"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEditingCat(cat)}
                          className="p-1.5 hover:bg-[#EFE9DC] rounded"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(cat.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 hover:bg-red-50 text-red-700 rounded font-medium"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Quick Subcategory Creator */}
      <form onSubmit={handleAddSubcategory} className="bg-white border border-[#E5DEC9] rounded-xl p-5 flex flex-wrap gap-3 items-end">
        <div className="flex-1 min-w-[180px]">
          <label className="block text-xs font-medium mb-1">Parent Category</label>
          <select
            value={subCatId}
            onChange={(e) => setSubCatId(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg bg-white"
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex-1 min-w-[200px]">
          <label className="block text-xs font-medium mb-1">New Subcategory Name</label>
          <input
            type="text"
            required
            value={subName}
            onChange={(e) => setSubName(e.target.value)}
            placeholder="e.g. Leather Wallets, Selvedge Jeans"
            className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
          />
        </div>
        <button type="submit" className="px-4 py-2 bg-[#141414] text-white text-xs font-semibold rounded-lg">
          Add Subcategory
        </button>
      </form>
    </div>
  );
};

// ============================================================================
// 3. HERO SLIDER & BANNER MANAGER
// ============================================================================
export const AdminBannersPanel: React.FC = () => {
  const { banners, user, saveBannerToCatalog, removeBannerFromCatalog } = useStore();
  const [editing, setEditing] = useState<Partial<BannerSlide> | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [bannerErr, setBannerErr] = useState('');
  const [bannerNotice, setBannerNotice] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !user) return;
    setBannerErr('');
    setBannerNotice('');
    const id = editing.id || `hero_slide_${Date.now().toString(36)}`;
    const payload = {
      title: (editing.title || '').trim(),
      subtitle: (editing.subtitle || '').trim(),
      tagline: (editing.tagline || 'A Brand Made With Love').trim(),
      ctaPrimaryText: (editing.ctaPrimaryText || 'SHOP NOW').trim(),
      ctaPrimaryLink: (editing.ctaPrimaryLink || 'shop').trim(),
      ctaSecondaryText: (editing.ctaSecondaryText || 'EXPLORE COLLECTION').trim(),
      ctaSecondaryLink: (editing.ctaSecondaryLink || 'winter').trim(),
      desktopImageUrl: (editing.desktopImageUrl || '').trim(),
      mobileImageUrl: (editing.mobileImageUrl || editing.desktopImageUrl || '').trim(),
      placement: (editing.placement || 'hero') as 'hero' | 'promo',
      sortOrder: Number(editing.sortOrder ?? banners.length + 1),
      isActive: editing.isActive !== false,
      ...(editing.startsAt ? { startsAt: editing.startsAt } : {}),
      ...(editing.endsAt ? { endsAt: editing.endsAt } : {}),
      ...(editing.createdAt ? { createdAt: editing.createdAt } : {}),
    };
    try {
      await saveBannerToCatalog(id, payload, !editing.id);
      setEditing(null);
      setBannerNotice(`Saved hero slide "${payload.title}".`);
    } catch (err) {
      setBannerErr(getCatalogErr(err, 'Unable to save hero slide.'));
    }
  };

  const reorderSlide = async (slide: BannerSlide, delta: number) => {
    if (!user) return;
    setBannerErr('');
    setBannerNotice('');
    const nextOrder = Math.max(1, slide.sortOrder + delta);
    try {
      await saveBannerToCatalog(
        slide.id,
        {
          title: slide.title,
          subtitle: slide.subtitle || '',
          tagline: slide.tagline || 'A Brand Made With Love',
          ctaPrimaryText: slide.ctaPrimaryText || 'SHOP NOW',
          ctaPrimaryLink: slide.ctaPrimaryLink || 'shop',
          ctaSecondaryText: slide.ctaSecondaryText || 'EXPLORE COLLECTION',
          ctaSecondaryLink: slide.ctaSecondaryLink || 'winter',
          desktopImageUrl: slide.desktopImageUrl,
          mobileImageUrl: slide.mobileImageUrl || slide.desktopImageUrl,
          placement: slide.placement || 'hero',
          sortOrder: nextOrder,
          isActive: slide.isActive !== false,
          ...(slide.startsAt ? { startsAt: slide.startsAt } : {}),
          ...(slide.endsAt ? { endsAt: slide.endsAt } : {}),
          ...(slide.createdAt ? { createdAt: slide.createdAt } : {}),
        },
        false
      );
      setBannerNotice(`Moved "${slide.title}" to position #${nextOrder}.`);
    } catch (err) {
      setBannerErr(getCatalogErr(err, 'Unable to reorder slide.'));
    }
  };

  const handleDeleteBanner = async (slide: BannerSlide) => {
    if (!user || deletingId) return;
    setBannerErr('');
    setBannerNotice('');
    setDeletingId(slide.id);
    try {
      await removeBannerFromCatalog(slide);
      setConfirmDeleteId(null);
      setBannerNotice(`Deleted slide "${slide.title}".`);
    } catch (err) {
      setBannerErr(getCatalogErr(err, 'Unable to delete hero slide.'));
    } finally {
      setDeletingId(null);
    }
  };

  const uploadBannerImg = async (file: File, field: 'desktopImageUrl' | 'mobileImageUrl') => {
    setBannerErr('');
    try {
      const url = await uploadBrandAsset(file, 'banners');
      setEditing((prev) => (prev ? { ...prev, [field]: url } : prev));
    } catch (err) {
      setBannerErr(err instanceof Error ? err.message : 'Upload failed.');
    }
  };

  return (
    <div className="space-y-6">
      {bannerNotice && <p className="text-xs text-[#166534] bg-[#F3EFE6] border border-[#E5DEC9] px-3 py-2 rounded-lg">{bannerNotice}</p>}
      {bannerErr && <p className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">{bannerErr}</p>}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-2xl font-semibold">Hero Slider &amp; Promotional Banners</h2>
          <p className="text-xs text-[#6B665C]">Control desktop/mobile hero visuals, headlines, buttons, order &amp; schedule.</p>
        </div>
        <button
          type="button"
          onClick={() =>
            setEditing({
              title: '',
              tagline: 'A Brand Made With Love',
              subtitle: '',
              ctaPrimaryText: 'SHOP NOW',
              ctaPrimaryLink: 'shop',
              ctaSecondaryText: 'EXPLORE COLLECTION',
              ctaSecondaryLink: 'winter',
              desktopImageUrl: '/src/assets/images/hero_dhaka_winter_couple_1796219894746.jpg',
              mobileImageUrl: '/src/assets/images/hero_dhaka_winter_couple_1796219894746.jpg',
              placement: 'hero',
              sortOrder: banners.length + 1,
              isActive: true,
            })
          }
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#141414] text-white text-xs font-semibold rounded-lg"
        >
          <Plus className="w-4 h-4 text-[#C6A25A]" />
          <span>Add Slide</span>
        </button>
      </div>

      {editing && (
        <form onSubmit={handleSave} className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Banner Headline *</label>
              <input
                type="text"
                required
                value={editing.title || ''}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Tagline / Kicker</label>
              <input
                type="text"
                value={editing.tagline || ''}
                onChange={(e) => setEditing({ ...editing, tagline: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Subtitle</label>
            <input
              type="text"
              value={editing.subtitle || ''}
              onChange={(e) => setEditing({ ...editing, subtitle: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="text"
              value={editing.ctaPrimaryText || ''}
              onChange={(e) => setEditing({ ...editing, ctaPrimaryText: e.target.value })}
              placeholder="Primary CTA Text"
              className="px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
            />
            <input
              type="text"
              value={editing.ctaPrimaryLink || ''}
              onChange={(e) => setEditing({ ...editing, ctaPrimaryLink: e.target.value })}
              placeholder="Destination (shop / winter)"
              className="px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
            />
            <input
              type="text"
              value={editing.ctaSecondaryText || ''}
              onChange={(e) => setEditing({ ...editing, ctaSecondaryText: e.target.value })}
              placeholder="Secondary CTA Text"
              className="px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
            />
            <input
              type="text"
              value={editing.ctaSecondaryLink || ''}
              onChange={(e) => setEditing({ ...editing, ctaSecondaryLink: e.target.value })}
              placeholder="Secondary Destination"
              className="px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Desktop Image URL / Upload *</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={editing.desktopImageUrl || ''}
                  onChange={(e) => setEditing({ ...editing, desktopImageUrl: e.target.value })}
                  className="flex-1 px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
                />
                <label className="px-3 py-2 text-xs bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg cursor-pointer">
                  Upload
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => e.target.files?.[0] && uploadBannerImg(e.target.files[0], 'desktopImageUrl')}
                  />
                </label>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Mobile Image URL / Upload</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={editing.mobileImageUrl || ''}
                  onChange={(e) => setEditing({ ...editing, mobileImageUrl: e.target.value })}
                  className="flex-1 px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
                />
                <label className="px-3 py-2 text-xs bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg cursor-pointer">
                  Upload
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => e.target.files?.[0] && uploadBannerImg(e.target.files[0], 'mobileImageUrl')}
                  />
                </label>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
            <div>
              <label className="block text-xs font-medium mb-1">Schedule Start (optional)</label>
              <input
                type="datetime-local"
                value={editing.startsAt ? editing.startsAt.slice(0, 16) : ''}
                onChange={(e) =>
                  setEditing({ ...editing, startsAt: e.target.value ? new Date(e.target.value).toISOString() : '' })
                }
                className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Schedule End (optional)</label>
              <input
                type="datetime-local"
                value={editing.endsAt ? editing.endsAt.slice(0, 16) : ''}
                onChange={(e) =>
                  setEditing({ ...editing, endsAt: e.target.value ? new Date(e.target.value).toISOString() : '' })
                }
                className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs pt-4">
              <input
                type="checkbox"
                checked={editing.isActive !== false}
                onChange={(e) => setEditing({ ...editing, isActive: e.target.checked })}
              />
              <span>Slide Active</span>
            </label>
          </div>

          <div className="flex gap-3">
            <button type="submit" className="px-5 py-2 bg-[#141414] text-white text-xs font-semibold rounded-lg">
              Save Hero Slide
            </button>
            <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 bg-[#F3EFE6] text-xs rounded-lg">
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {banners.map((slide) => (
          <div key={slide.id} className="bg-white border border-[#E5DEC9] rounded-xl overflow-hidden flex flex-col">
            <div className="aspect-[16/9] bg-[#141414] relative">
              <img
                src={slide.desktopImageUrl}
                alt={slide.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <span className="absolute top-3 left-3 px-2.5 py-1 bg-black/75 text-white text-[11px] rounded">
                #{slide.sortOrder} · {slide.isActive ? 'Active' : 'Inactive'}
              </span>
            </div>
            <div className="p-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="font-semibold text-sm truncate">{slide.title}</h3>
                <p className="text-xs text-[#6B665C] truncate">{slide.subtitle}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {confirmDeleteId === slide.id ? (
                  <>
                    <button
                      type="button"
                      disabled={deletingId === slide.id}
                      onClick={() => handleDeleteBanner(slide)}
                      className="px-2.5 py-1 bg-red-700 text-white text-xs rounded font-semibold disabled:opacity-50"
                    >
                      {deletingId === slide.id ? 'Removing...' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2 py-1 bg-[#F3EFE6] text-xs rounded"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" onClick={() => reorderSlide(slide, -1)} className="p-1.5 hover:bg-[#FAF8F4] rounded">
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => reorderSlide(slide, 1)} className="p-1.5 hover:bg-[#FAF8F4] rounded">
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => setEditing(slide)} className="p-1.5 hover:bg-[#FAF8F4] rounded">
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(slide.id)}
                      className="p-1.5 hover:bg-red-50 text-red-700 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
