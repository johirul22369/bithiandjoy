import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Edit3, Film, Images, Plus, Star, Trash2, Upload, X } from 'lucide-react';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { uploadBrandAsset, uploadMultipleProductImages } from '../lib/storageUpload';
import { isSafeHttpUrl, parseVideoUrl } from '../lib/videoEmbed';
import { formatBDT, slugify } from '../lib/formatters';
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
export const AdminProductsPanel: React.FC = () => {
  const { products, categories, subcategories, user } = useStore();
  const [editing, setEditing] = useState<Partial<Product> | null>(null);
  const [sizesInput, setSizesInput] = useState('S, M, L, XL');
  const [colorsInput, setColorsInput] = useState('Charcoal, Ivory');
  const [galleryImages, setGalleryImages] = useState<string[]>([]);
  const [imageUrlToAdd, setImageUrlToAdd] = useState('');
  const [uploadingImages, setUploadingImages] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [listNotice, setListNotice] = useState('');

  const openNew = () => {
    const defaultCat = categories[0];
    setErrorMsg('');
    setEditing({
      title: '',
      description: '',
      sku: `JB-${Math.floor(1000 + Math.random() * 9000)}`,
      categoryId: defaultCat?.id || 'cat-winter-collection',
      categoryName: defaultCat?.name || 'Winter Collection',
      subcategoryId: '',
      subcategoryName: '',
      videoUrl: '',
      regularPrice: 3500,
      discountPrice: 2950,
      stock: 20,
      isAvailable: true,
      isFeatured: true,
      isNewArrival: true,
      isBestSeller: false,
      isTrending: false,
      isFlashSale: false,
    });
    setSizesInput('S, M, L, XL');
    setColorsInput('Charcoal, Ivory');
    setGalleryImages(['/src/assets/images/product_winter_parka_1796219897861.jpg']);
    setImageUrlToAdd('');
  };

  const openEdit = (p: Product) => {
    setErrorMsg('');
    setEditing(p);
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
    const cleanTitle = (editing.title || '').trim();
    const cleanSku = (editing.sku || 'JB-001').trim().toUpperCase();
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

    const titleSlug = slugify(cleanTitle);
    const id = editing.id || `prod_${titleSlug || 'item'}_${Date.now().toString(36)}`;
    const fallbackSlug = id.toLowerCase().replace(/[^a-z0-9-]/g, '-');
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

    const payload = {
      title: cleanTitle,
      slug,
      description: (editing.description || 'Crafted by JOY & BITHI.').trim(),
      sku: cleanSku,
      categoryId: editing.categoryId || catObj?.id || 'cat-winter-collection',
      categoryName: catObj?.name || editing.categoryName || 'Winter Collection',
      subcategoryId: subObj?.id || '',
      subcategoryName: subObj?.name || '',
      regularPrice: Number(editing.regularPrice || 0),
      discountPrice: Number(editing.discountPrice || 0),
      stock: Number(editing.stock || 0),
      images: images.length > 0 ? images : ['/src/assets/images/product_winter_parka_1796219897861.jpg'],
      ...(rawVideo ? { videoUrl: rawVideo } : { videoUrl: '' }),
      sizes,
      colors,
      specifications: editing.specifications || [],
      isAvailable: editing.isAvailable !== false,
      isFeatured: Boolean(editing.isFeatured),
      isNewArrival: Boolean(editing.isNewArrival),
      isBestSeller: Boolean(editing.isBestSeller),
      isTrending: Boolean(editing.isTrending),
      isFlashSale: Boolean(editing.isFlashSale),
      ratingAvg: editing.ratingAvg ?? 4.9,
      ratingCount: editing.ratingCount ?? 0,
      soldCount: editing.soldCount ?? 0,
      createdAt: editing.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'products', id), payload);
      await logAdminAudit(
        user.uid,
        user.email || '',
        editing.id ? 'UPDATE_PRODUCT' : 'CREATE_PRODUCT',
        'products',
        id,
        `${editing.id ? 'Updated' : 'Created'} product "${payload.title}" (${payload.sku})`
      );
      setEditing(null);
      setListNotice(`Saved product "${payload.title}".`);
    } catch (err) {
      setErrorMsg(getCatalogErr(err, 'Unable to save product. Check required fields and permissions.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: Product) => {
    if (!user) return;
    setListNotice('');
    setErrorMsg('');
    try {
      await deleteDoc(doc(db, 'products', p.id));
      await logAdminAudit(user.uid, user.email || '', 'DELETE_PRODUCT', 'products', p.id, `Deleted "${p.title}"`);
      setListNotice(`Deleted "${p.title}".`);
    } catch (err) {
      setErrorMsg(getCatalogErr(err, 'Unable to delete product.'));
    }
  };

  const parsedEditingVideo = editing?.videoUrl ? parseVideoUrl(editing.videoUrl) : null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold">Products &amp; Inventory</h2>
          <p className="text-xs text-[#6B665C]">{products.length} products in catalog</p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#141414] text-white text-xs font-semibold rounded-lg"
        >
          <Plus className="w-4 h-4 text-[#C6A25A]" />
          <span>Add Product</span>
        </button>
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
        <form onSubmit={handleSave} className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-5">
          <h3 className="font-display text-xl font-semibold">
            {editing.id ? `Edit: ${editing.title}` : 'New Product'}
          </h3>
          {errorMsg && <p className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">{errorMsg}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Product Title *</label>
              <input
                type="text"
                required
                minLength={2}
                value={editing.title || ''}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">SKU *</label>
              <input
                type="text"
                required
                minLength={2}
                value={editing.sku || ''}
                onChange={(e) => setEditing({ ...editing, sku: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-[#E5DEC9] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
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
              <label className="block text-xs font-medium mb-1">Subcategory</label>
              <select
                value={editing.subcategoryId || ''}
                onChange={(e) => setEditing({ ...editing, subcategoryId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg bg-white"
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
              <label className="block text-xs font-medium mb-1">Stock Quantity</label>
              <input
                type="number"
                min={0}
                required
                value={editing.stock ?? 0}
                onChange={(e) => setEditing({ ...editing, stock: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Regular Price (BDT ৳)</label>
              <input
                type="number"
                min={0}
                required
                value={editing.regularPrice ?? 0}
                onChange={(e) => setEditing({ ...editing, regularPrice: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Discount Price (BDT ৳)</label>
              <input
                type="number"
                min={0}
                value={editing.discountPrice ?? 0}
                onChange={(e) => setEditing({ ...editing, discountPrice: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Sizes (comma separated)</label>
              <input
                type="text"
                value={sizesInput}
                onChange={(e) => setSizesInput(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Colors (comma separated)</label>
            <input
              type="text"
              value={colorsInput}
              onChange={(e) => setColorsInput(e.target.value)}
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

          {/* Optional Product Tutorial / Showcase Video (Upload OR Any Platform URL) */}
          <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#E5DEC9] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#141414] flex items-center gap-1.5">
                  <Film className="w-4 h-4 text-[#C6A25A]" />
                  <span>Tutorial / Showcase Video (Optional)</span>
                </p>
                <p className="text-[11px] text-[#6B665C]">
                  Upload a video directly from gallery OR paste a YouTube, YouTube Shorts, TikTok, Facebook, Instagram, or Vimeo link.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-white border border-[#E5DEC9] text-[#141414] rounded-lg cursor-pointer hover:border-[#141414]">
                <Upload className="w-3.5 h-3.5 text-[#C6A25A]" />
                <span>{uploadingVideo ? 'Uploading Video...' : 'Upload Video from Gallery'}</span>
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
                placeholder="https://youtube.com/... or https://tiktok.com/@.../video/... (Leave empty if no video)"
                className="flex-1 px-3 py-2 text-xs bg-white border border-[#E5DEC9] rounded-lg font-mono"
              />
              {editing.videoUrl && (
                <button
                  type="button"
                  onClick={() => setEditing({ ...editing, videoUrl: '' })}
                  className="px-3 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg"
                >
                  Clear
                </button>
              )}
            </div>

            {parsedEditingVideo && parsedEditingVideo.kind !== 'invalid' && (
              <p className="text-[11px] text-[#166534] font-medium">
                Detected source: {parsedEditingVideo.platform} — will display cleanly inside product gallery.
              </p>
            )}
            {parsedEditingVideo?.kind === 'invalid' && (
              <p className="text-[11px] text-red-700">Invalid video URL. Please enter a valid https:// video link.</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Description *</label>
            <textarea
              rows={3}
              required
              value={editing.description || ''}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg"
            />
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

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saving || uploadingImages || uploadingVideo}
              className="px-5 py-2 bg-[#141414] text-white text-xs font-semibold rounded-lg disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Product'}
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="px-4 py-2 bg-[#F3EFE6] text-xs font-medium rounded-lg"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-[#E5DEC9] rounded-xl overflow-x-auto">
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
            {products.map((p) => (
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
                  <div className="inline-flex items-center gap-2">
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
                      onClick={() => handleDelete(p)}
                      aria-label="Delete product"
                      className="p-1.5 hover:bg-red-50 text-red-700 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ============================================================================
// 2. DYNAMIC CATEGORY & SUBCATEGORY MANAGER
// ============================================================================
export const AdminCategoriesPanel: React.FC = () => {
  const { categories, subcategories, user } = useStore();
  const [editingCat, setEditingCat] = useState<Partial<Category> | null>(null);
  const [subName, setSubName] = useState('');
  const [subCatId, setSubCatId] = useState(categories[0]?.id || '');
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
      createdAt: editingCat.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'categories', id), payload);
      await logAdminAudit(user.uid, user.email || '', 'SAVE_CATEGORY', 'categories', id, `Saved category "${payload.name}"`);
      setEditingCat(null);
      setCatNotice(`Saved category "${payload.name}".`);
    } catch (err) {
      setCatError(getCatalogErr(err, 'Unable to save category.'));
    }
  };

  const handleDeleteCategory = async (cat: Category) => {
    if (!user) return;
    setCatError('');
    setCatNotice('');
    try {
      await deleteDoc(doc(db, 'categories', cat.id));
      await logAdminAudit(user.uid, user.email || '', 'DELETE_CATEGORY', 'categories', cat.id, `Deleted category "${cat.name}"`);
      setCatNotice(`Deleted category "${cat.name}".`);
    } catch (err) {
      setCatError(getCatalogErr(err, 'Unable to delete category.'));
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
          await setDoc(parentRef, {
            name: parentObj.name,
            slug: parentObj.slug,
            parentGroup: parentObj.parentGroup,
            description: parentObj.description || '',
            imageUrl: parentObj.imageUrl || '',
            bannerUrl: parentObj.bannerUrl || '',
            sortOrder: Number(parentObj.sortOrder ?? 1),
            isActive: parentObj.isActive !== false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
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
                type="number"
                value={editingCat.sortOrder ?? 1}
                onChange={(e) => setEditingCat({ ...editingCat, sortOrder: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg"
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

      {/* Categories Table */}
      <div className="bg-white border border-[#E5DEC9] rounded-xl overflow-x-auto">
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
                    <button
                      type="button"
                      onClick={() => setEditingCat(cat)}
                      className="p-1.5 hover:bg-[#EFE9DC] rounded mr-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCategory(cat)}
                      className="p-1.5 hover:bg-red-50 text-red-700 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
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
  const { banners, user } = useStore();
  const [editing, setEditing] = useState<Partial<BannerSlide> | null>(null);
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
      createdAt: editing.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'banners', id), payload);
      await logAdminAudit(user.uid, user.email || '', 'SAVE_BANNER', 'banners', id, `Saved hero slide "${payload.title}"`);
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
      const refDoc = doc(db, 'banners', slide.id);
      const snap = await getDoc(refDoc);
      if (snap.exists()) {
        await updateDoc(refDoc, { sortOrder: nextOrder, updatedAt: serverTimestamp() });
      } else {
        await setDoc(refDoc, {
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
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setBannerNotice(`Moved "${slide.title}" to position #${nextOrder}.`);
    } catch (err) {
      setBannerErr(getCatalogErr(err, 'Unable to reorder slide.'));
    }
  };

  const handleDeleteBanner = async (slide: BannerSlide) => {
    if (!user) return;
    setBannerErr('');
    setBannerNotice('');
    try {
      await deleteDoc(doc(db, 'banners', slide.id));
      await logAdminAudit(user.uid, user.email || '', 'DELETE_BANNER', 'banners', slide.id, `Deleted hero slide "${slide.title}"`);
      setBannerNotice(`Deleted slide "${slide.title}".`);
    } catch (err) {
      setBannerErr(getCatalogErr(err, 'Unable to delete hero slide.'));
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
                  onClick={() => handleDeleteBanner(slide)}
                  className="p-1.5 hover:bg-red-50 text-red-700 rounded"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
