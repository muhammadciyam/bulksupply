"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Plus, Trash2, X, Image as ImageIcon, Info, Tag, Boxes, Video, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import {
  removeProductImage,
  addProductImagesToProduct,
  replaceProductImage,
  moveProductImage,
  startProductVideoUpload,
} from "../actions";
import { isNextNavigationSignal } from "@/lib/is-redirect-error";
import { shrinkImage, shrinkImages } from "@/lib/shrink-image";
import { SubmitButton } from "@/components/SubmitButton";
import { FileChooserInput } from "@/components/FileChooserInput";

const inputClass =
  "w-full border border-gray-300 rounded px-3 py-2 bg-gray-50 focus:outline-none focus:ring-2 focus:ring-brand-green/30 focus:border-brand-green";

type Category = { id: string; name: string; parentId: string | null };
type UnitRow = {
  id?: string;
  label: string;
  packSize: string;
  price: string;
  priceExGst?: string;
  gstApplicable?: boolean;
  costPrice?: string;
  costPriceIncGst?: string;
};

function emptyUnit(): UnitRow {
  return {
    label: "",
    packSize: "",
    price: "",
    priceExGst: "",
    gstApplicable: false,
    costPrice: "",
    costPriceIncGst: "",
  };
}

// Derives the GST-inclusive amount from an excl.-GST amount + the shop-wide
// GST percentage (set in Settings). A 0% rate is a valid rate (not "unset"),
// so this still computes (incl. = excl. when the rate is 0) — it only
// bails out when there's no excl.-GST amount to work from yet.
function calcIncGst(exGst: string, gstPercent: number): string {
  const ex = Number(exGst);
  if (!ex) return "";
  return (ex * (1 + gstPercent / 100)).toFixed(2);
}

// The reverse: excl.-GST amount from a GST-inclusive one.
function calcExGst(incGst: string, gstPercent: number): string {
  const inc = Number(incGst);
  if (!inc) return "";
  return (inc / (1 + gstPercent / 100)).toFixed(2);
}

type ImageRow = {
  id: string;
  imageUrl: string;
  label?: string | null;
  price?: number | null;
  outOfStock?: boolean;
  stockQty?: number | null;
};
type PendingImage = { tempId: string; previewUrl: string };
// A photo picked on the New product page, not uploaded yet: it's sent with
// the form on Save, together with its own name / price / stock flag.
type DraftImage = {
  key: string;
  file: File;
  previewUrl: string;
  label: string;
  price: string;
  stock: string;
  outOfStock: boolean;
};

type Props = {
  categories: Category[];
  action: (formData: FormData) => void;
  submitLabel: string;
  productId?: string;
  gstPercent: number;
  initial?: {
    name: string;
    sku?: string;
    categoryId: string;
    extraCategoryIds?: string[];
    priceByPhoto?: boolean;
    description: string;
    stockStatus: string;
    units: UnitRow[];
    quantityOnHand?: number;
    lowStockThreshold?: number;
    images?: ImageRow[];
    videoUrl?: string | null;
  };
  showInventoryFields?: boolean;
  showSku?: boolean;
};

// Per-photo stock. Blank = not tracked (only the Out of stock tick applies);
// a number is shown to customers and goes down with each order.
function StockField({
  name,
  value,
  defaultValue,
  onChange,
}: {
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (v: string) => void;
}) {
  const [local, setLocal] = useState(defaultValue ?? "");
  const current = value ?? local;
  const n = current.trim() === "" ? null : Number(current);
  return (
    <div>
      <div className="flex items-center rounded border border-gray-300 bg-gray-50">
        <span className="pl-2 text-[10px] text-gray-500 whitespace-nowrap">Stock</span>
        <input
          name={name}
          type="number"
          min={0}
          step={1}
          inputMode="numeric"
          value={current}
          onChange={(e) => (onChange ? onChange(e.target.value) : setLocal(e.target.value))}
          placeholder="not tracked"
          aria-label="Stock available for this photo"
          className="w-full min-w-0 bg-transparent px-2 py-1 text-xs outline-none"
        />
      </div>
      {n === 0 && <p className="mt-0.5 text-[10px] font-semibold text-brand-red">Sold out — hidden from ordering</p>}
      {n != null && n > 0 && n <= 5 && <p className="mt-0.5 text-[10px] text-amber-600">Low — customers see “Only {n} left”</p>}
    </div>
  );
}

// In price-by-photo mode the unit table only holds optional details (name,
// pack size, GST, cost), so it folds away; otherwise it's shown as before.
// A closed <details> still submits its inputs with the form.
function UnitDetailsWrapper({
  collapsed,
  summary,
  children,
}: {
  collapsed: boolean;
  summary: string;
  children: React.ReactNode;
}) {
  if (!collapsed) return <>{children}</>;
  return (
    <details className="rounded-md border border-gray-200 px-3 py-2 [&[open]>summary]:mb-3">
      <summary className="cursor-pointer text-xs font-semibold text-gray-600">
        Unit &amp; cost details <span className="font-normal text-gray-400">(optional) — {summary}</span>
      </summary>
      {children}
    </details>
  );
}

// Extra categories the product also appears under on the storefront. The main
// category is always included, so it's shown ticked and locked here.
function ExtraCategoryPicker({
  categories,
  mainCategoryId,
  initialIds,
}: {
  categories: Category[];
  mainCategoryId: string;
  initialIds: string[];
}) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initialIds));
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const extraCount = [...selected].filter((id) => id !== mainCategoryId).length;
  const groups = categories
    .filter((c) => !c.parentId)
    .map((parent) => ({ parent, children: categories.filter((c) => c.parentId === parent.id) }));

  const renderBox = (c: Category, sub = false) => {
    const isMain = c.id === mainCategoryId;
    return (
      <label
        key={c.id}
        className={`flex items-center gap-2 rounded px-2 py-1 text-sm ${sub ? "ml-5 text-gray-600" : "font-medium text-gray-800"} ${
          isMain ? "bg-brand-green/10" : "hover:bg-gray-50 cursor-pointer"
        }`}
      >
        <input
          type="checkbox"
          checked={isMain || selected.has(c.id)}
          disabled={isMain}
          onChange={() => toggle(c.id)}
          className="h-4 w-4 accent-brand-green"
        />
        <span className="truncate">{c.name}</span>
        {isMain && <span className="ml-auto text-[10px] font-semibold text-brand-green">Main</span>}
      </label>
    );
  };

  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">
        Also show in{" "}
        <span className="font-normal text-gray-400">
          ({extraCount === 0 ? "optional" : `${extraCount} more categor${extraCount === 1 ? "y" : "ies"}`})
        </span>
      </label>
      {[...selected]
        .filter((id) => id !== mainCategoryId)
        .map((id) => (
          <input key={id} type="hidden" name="extraCategoryIds" value={id} />
        ))}
      <div className="max-h-56 overflow-y-auto rounded border border-gray-200 bg-white p-2 grid grid-cols-1 sm:grid-cols-2 gap-x-4">
        {groups.map(({ parent, children }) => (
          <div key={parent.id} className="py-0.5">
            {renderBox(parent)}
            {children.map((c) => renderBox(c, true))}
          </div>
        ))}
      </div>
      <p className="text-[11px] text-gray-400 mt-1">
        Customers will find this product in each ticked category as well as its main one.
      </p>
    </div>
  );
}

function ProductImages({
  initialImages,
  productId,
  priceByPhoto = false,
}: {
  initialImages: ImageRow[];
  productId?: string;
  priceByPhoto?: boolean;
}) {
  // `initialImages` is re-fetched by the server after every save (new images
  // included), so it — not local state — stays the source of truth here.
  // Removals and instant adds (when editing an existing product) need client
  // state too, since they take effect immediately without waiting for the
  // surrounding form to be submitted.
  const [removedIds, setRemovedIds] = useState<Set<string>>(new Set());
  const [addedImages, setAddedImages] = useState<ImageRow[]>([]);
  const [pendingImages, setPendingImages] = useState<PendingImage[]>([]);
  const [fileChooserKey, setFileChooserKey] = useState(0);
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);
  const draftFilesRef = useRef<HTMLInputElement>(null);
  const [drafts, setDrafts] = useState<DraftImage[]>([]);

  // Photo swaps and reorders show at once, before the server's fresh list arrives.
  const [replacedUrls, setReplacedUrls] = useState<Record<string, string>>({});
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [order, setOrder] = useState<string[] | null>(null);

  const seen = new Set<string>();
  const images = [...initialImages, ...addedImages]
    .filter((img) => !removedIds.has(img.id) && !seen.has(img.id) && seen.add(img.id))
    .map((img) => (replacedUrls[img.id] ? { ...img, imageUrl: replacedUrls[img.id] } : img))
    .sort((a, b) => {
      if (!order) return 0;
      const ia = order.indexOf(a.id);
      const ib = order.indexOf(b.id);
      return (ia < 0 ? Infinity : ia) - (ib < 0 ? Infinity : ib);
    });

  // New-product mode: the hidden file input that actually submits the photos
  // is rebuilt from `drafts`, so its order always matches the detail fields.
  useEffect(() => {
    if (!draftFilesRef.current) return;
    const dt = new DataTransfer();
    for (const d of drafts) dt.items.add(d.file);
    draftFilesRef.current.files = dt.files;
  }, [drafts]);

  // Free the local previews when leaving the page.
  const draftsRef = useRef(drafts);
  useEffect(() => {
    draftsRef.current = drafts;
  }, [drafts]);
  useEffect(() => () => draftsRef.current.forEach((d) => URL.revokeObjectURL(d.previewUrl)), []);

  async function handlePickDrafts(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = Array.from(e.target.files ?? []);
    if (raw.length === 0) return;
    // Shrunk now, so the whole form (all photos together) stays under the upload limit.
    const picked = await shrinkImages(raw);
    const stamp = Date.now();
    setDrafts((prev) => [
      ...prev,
      ...picked.map((file, i) => ({
        key: `draft-${stamp}-${i}`,
        file,
        previewUrl: URL.createObjectURL(file),
        label: "",
        price: "",
        stock: "",
        outOfStock: false,
      })),
    ]);
    setFileChooserKey((k) => k + 1);
  }

  function updateDraft(key: string, patch: Partial<DraftImage>) {
    setDrafts((prev) => prev.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  }

  function removeDraft(key: string) {
    setDrafts((prev) => {
      const gone = prev.find((d) => d.key === key);
      if (gone) URL.revokeObjectURL(gone.previewUrl);
      return prev.filter((d) => d.key !== key);
    });
  }

  function moveDraft(key: string, dir: -1 | 1) {
    setDrafts((prev) => {
      const i = prev.findIndex((d) => d.key === key);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }

  function handleRemove(id: string) {
    setError("");
    // Optimistic: hide immediately, restore it if the server call fails.
    setRemovedIds((ids) => new Set(ids).add(id));
    startTransition(async () => {
      try {
        await removeProductImage(id);
      } catch (err) {
        if (isNextNavigationSignal(err)) throw err;
        setRemovedIds((ids) => {
          const next = new Set(ids);
          next.delete(id);
          return next;
        });
        setError(err instanceof Error ? err.message : "Could not remove that image");
      }
    });
  }

  function handleReplace(id: string, file: File | undefined) {
    if (!file) return;
    setError("");
    const preview = URL.createObjectURL(file);
    const previous = images.find((img) => img.id === id)?.imageUrl;
    setReplacedUrls((m) => ({ ...m, [id]: preview }));
    setReplacingId(id);
    startTransition(async () => {
      try {
        const fd = new FormData();
        fd.append("imageFile", await shrinkImage(file));
        const res = await replaceProductImage(id, fd);
        if ("error" in res) throw new Error(res.error);
        setReplacedUrls((m) => ({ ...m, [id]: res.imageUrl }));
      } catch (err) {
        if (isNextNavigationSignal(err)) throw err;
        setReplacedUrls((m) => {
          const next = { ...m };
          if (previous) next[id] = previous;
          else delete next[id];
          return next;
        });
        setError(err instanceof Error ? err.message : "Could not change that photo");
      } finally {
        setReplacingId(null);
        URL.revokeObjectURL(preview);
      }
    });
  }

  function handleMove(id: string, dir: -1 | 1) {
    setError("");
    const ids = images.map((img) => img.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    const before = order;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setOrder(ids);
    startTransition(async () => {
      try {
        await moveProductImage(id, dir);
      } catch (err) {
        if (isNextNavigationSignal(err)) throw err;
        setOrder(before);
        setError(err instanceof Error ? err.message : "Could not move that photo");
      }
    });
  }

  function handleAdd() {
    if (!productId) return;
    setError("");

    const files = Array.from(fileInputRef.current?.files ?? []);
    const url = urlInputRef.current?.value.trim();
    if (!files.length && !url) {
      setError("Choose a file or paste an image URL first");
      return;
    }


    // Optimistic: show a preview tile immediately (local blob preview for
    // files, the pasted URL itself for the URL case), swapped for the real
    // stored image — or removed — once the server responds.
    const staged: PendingImage[] = [
      ...files.map((f, i) => ({ tempId: `pending-${Date.now()}-${i}`, previewUrl: URL.createObjectURL(f) })),
      ...(url ? [{ tempId: `pending-${Date.now()}-url`, previewUrl: url }] : []),
    ];
    setPendingImages((prev) => [...prev, ...staged]);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (urlInputRef.current) urlInputRef.current.value = "";
    setFileChooserKey((k) => k + 1);

    startTransition(async () => {
      try {
        const formData = new FormData();
        for (const file of await shrinkImages(files)) formData.append("imageFile", file);
        if (url) formData.append("imageUrl", url);
        const res = await addProductImagesToProduct(productId, formData);
        if ("error" in res) throw new Error(res.error);
        setAddedImages((prev) => [...prev, ...res.added]);
      } catch (err) {
        if (isNextNavigationSignal(err)) throw err;
        setError(err instanceof Error ? err.message : "Could not add that image");
      } finally {
        setPendingImages((prev) => prev.filter((p) => !staged.some((s) => s.tempId === p.tempId)));
        for (const s of staged) URL.revokeObjectURL(s.previewUrl);
      }
    });
  }

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-6 space-y-3">
      <div className="flex items-center gap-2 text-brand-navy">
        <ImageIcon size={16} />
        <h3 className="text-sm font-semibold">Product Images</h3>
      </div>
      {images.length > 0 || pendingImages.length > 0 || drafts.length > 0 ? (
        <div className="flex flex-wrap gap-3">
          {drafts.map((d, i) => (
            <div key={d.key} className="w-36 shrink-0 space-y-1.5">
              <input type="hidden" name="newImgLabel" value={d.label} />
              <input type="hidden" name="newImgPrice" value={d.price} />
              <input type="hidden" name="newImgOutOfStock" value={d.outOfStock ? "1" : ""} />
              <input type="hidden" name="newImgStock" value={d.stock} />
              <div className="relative h-36 w-36 rounded-md overflow-hidden border border-gray-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={d.previewUrl} alt="" className="h-full w-full object-cover" />
                {i === 0 && (
                  <span className="absolute bottom-1 left-1 rounded bg-brand-green px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    Main photo
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => removeDraft(d.key)}
                  aria-label="Remove photo"
                  className="absolute top-1 right-1 h-6 w-6 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-brand-red"
                >
                  <X size={12} />
                </button>
                {drafts.length > 1 && (
                  <div className="absolute bottom-1 right-1 flex gap-1">
                    <button
                      type="button"
                      onClick={() => moveDraft(d.key, -1)}
                      disabled={i === 0}
                      aria-label="Move photo left"
                      className="h-6 w-6 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 disabled:opacity-30"
                    >
                      <ChevronLeft size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveDraft(d.key, 1)}
                      disabled={i === drafts.length - 1}
                      aria-label="Move photo right"
                      className="h-6 w-6 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 disabled:opacity-30"
                    >
                      <ChevronRight size={13} />
                    </button>
                  </div>
                )}
              </div>
              <input
                value={d.label}
                onChange={(e) => updateDraft(d.key, { label: e.target.value })}
                placeholder="Name (optional)"
                aria-label="Photo name"
                className="w-full border border-gray-300 rounded px-2 py-1 bg-gray-50 text-xs"
              />
              <input
                type="number"
                step="0.01"
                min={0}
                value={d.price}
                onChange={(e) => updateDraft(d.key, { price: e.target.value })}
                placeholder={priceByPhoto ? "Price (MVR)" : "Own price (optional)"}
                aria-label="Photo price"
                className="w-full border border-gray-300 rounded px-2 py-1 bg-gray-50 text-xs"
              />
              <StockField value={d.stock} onChange={(v) => updateDraft(d.key, { stock: v })} />
              <label className="flex items-center gap-1.5 text-xs text-gray-600">
                <input
                  type="checkbox"
                  checked={d.outOfStock}
                  onChange={(e) => updateDraft(d.key, { outOfStock: e.target.checked })}
                  className="h-3.5 w-3.5 accent-brand-red"
                />
                Out of stock
              </label>
            </div>
          ))}
          {images.map((img, idx) => (
            <div key={img.id} className="w-36 shrink-0 space-y-1.5">
              <input type="hidden" name="imgId" value={img.id} />
              <div className="group/photo relative h-36 w-36 rounded-md overflow-hidden border border-gray-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.imageUrl}
                  alt=""
                  className={`h-full w-full object-cover ${replacingId === img.id ? "opacity-50" : ""}`}
                />
                {replacingId === img.id && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="h-5 w-5 border-2 border-brand-green border-t-transparent rounded-full animate-spin" />
                  </div>
                )}
                {idx === 0 && (
                  <span className="absolute top-1 left-1 rounded bg-brand-green px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    Main photo
                  </span>
                )}
                {/* Change this photo's picture, keeping its name, price and stock. */}
                <label
                  className={`absolute bottom-1 left-1 flex cursor-pointer items-center gap-1 rounded-full bg-white/95 px-2 py-1 text-[10px] font-semibold text-brand-navy shadow hover:bg-white ${
                    busy ? "pointer-events-none opacity-50" : ""
                  }`}
                  title="Replace this photo with a new picture"
                >
                  <RefreshCw size={11} /> Change
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    disabled={busy}
                    onChange={(e) => {
                      handleReplace(img.id, e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                {images.length > 1 && (
                  <div className="absolute bottom-1 right-1 flex gap-1">
                    <button
                      type="button"
                      onClick={() => handleMove(img.id, -1)}
                      disabled={busy || idx === 0}
                      aria-label="Move photo left"
                      title={idx === 1 ? "Make this the main photo" : "Move left"}
                      className="h-6 w-6 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 disabled:opacity-30"
                    >
                      <ChevronLeft size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMove(img.id, 1)}
                      disabled={busy || idx === images.length - 1}
                      aria-label="Move photo right"
                      title="Move right"
                      className="h-6 w-6 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 disabled:opacity-30"
                    >
                      <ChevronRight size={13} />
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => handleRemove(img.id)}
                  disabled={busy}
                  aria-label="Remove image"
                  className="absolute top-1 right-1 h-6 w-6 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-brand-red disabled:opacity-50"
                >
                  <X size={12} />
                </button>
              </div>
              <input
                name="imgLabel"
                defaultValue={img.label ?? ""}
                placeholder="Name (optional)"
                aria-label="Photo name"
                className="w-full border border-gray-300 rounded px-2 py-1 bg-gray-50 text-xs"
              />
              <input
                name="imgPrice"
                type="number"
                step="0.01"
                min={0}
                defaultValue={img.price ?? ""}
                placeholder={priceByPhoto ? "Price (MVR)" : "Own price (optional)"}
                aria-label="Photo price"
                className="w-full border border-gray-300 rounded px-2 py-1 bg-gray-50 text-xs"
              />
              <StockField name="imgStock" defaultValue={img.stockQty != null ? String(img.stockQty) : ""} />
              <label className="flex items-center gap-1.5 text-xs text-gray-600">
                <input
                  type="checkbox"
                  name={`imgOutOfStock_${img.id}`}
                  defaultChecked={img.outOfStock ?? false}
                  className="h-3.5 w-3.5 accent-brand-red"
                />
                Out of stock
              </label>
            </div>
          ))}
          {pendingImages.map((p) => (
            <div key={p.tempId} className="relative h-36 w-36 rounded-md overflow-hidden border border-gray-200 shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.previewUrl} alt="" className="h-full w-full object-cover opacity-50" />
              <div className="absolute inset-0 flex items-center justify-center bg-black/10">
                <div className="h-4 w-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-gray-400">No images yet.</p>
      )}
      {error && <p className="text-xs text-brand-red">{error}</p>}
      <p className="text-[11px] text-gray-400">
        {productId
          ? `Use Change to swap a photo's picture (its name, price and stock stay), and the arrows to reorder; the first photo is the main one. Both apply straight away. Each photo can have its own name, price (blank = ${priceByPhoto ? "lowest photo price" : "unit price"}) and stock (blank = not tracked). Click Save to apply those.`
          : `Each photo can have its own name (e.g. a flavour or colour), price (blank = ${priceByPhoto ? "lowest photo price" : "unit price"}) and stock (blank = not tracked). The first photo is the main one; use the arrows to reorder. Photos upload when you save.`}
      </p>

      <div className="space-y-2 pt-1">
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">Add photos from your computer</label>
          {productId ? (
            <FileChooserInput
              key={fileChooserKey}
              ref={fileInputRef}
              name="imageFile"
              multiple
              accept="image/jpeg,image/png,image/webp"
            />
          ) : (
            <>
              <FileChooserInput
                key={fileChooserKey}
                multiple
                label={drafts.length ? "Add more photos" : "Choose photos"}
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePickDrafts}
              />
              <input ref={draftFilesRef} type="file" name="imageFile" multiple hidden tabIndex={-1} />
            </>
          )}
        </div>
        <p className="text-[11px] text-gray-400">or paste an image URL below to fetch it automatically</p>
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">Image URL</label>
          <input
            ref={urlInputRef}
            type="url"
            name="imageUrl"
            placeholder="https://example.com/product.jpg"
            className="w-full border border-gray-300 rounded px-3 py-2 bg-gray-50 text-sm"
          />
        </div>

        {productId && (
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleAdd}
              disabled={busy}
              className="bg-brand-green hover:bg-brand-green-dark text-white text-sm font-semibold px-4 py-2 rounded disabled:opacity-60"
            >
              {busy ? "Adding..." : "Add"}
            </button>
            <SubmitButton
              pendingLabel="Saving..."
              className="border border-gray-300 text-gray-700 text-sm font-semibold px-4 py-2 rounded hover:bg-gray-50 disabled:opacity-60"
            >
              Save
            </SubmitButton>
          </div>
        )}
      </div>
    </div>
  );
}

const VIDEO_MAX_SECONDS = 10;
const VIDEO_MAX_BYTES = 50 * 1024 * 1024;
const VIDEO_ACCEPT = "video/mp4,video/webm,video/quicktime";

// Reads a local video file's duration in the browser before uploading.
function readVideoDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(video.duration);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read that video file"));
    };
    video.src = url;
  });
}

// One short product video. The file goes straight from the browser to
// storage via a signed URL (Server Actions cap uploads at 1MB); the hidden
// "videoUrl" input then carries the result into the form's Save.
function ProductVideo({ initialUrl }: { initialUrl: string | null }) {
  const [videoUrl, setVideoUrl] = useState(initialUrl ?? "");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [chooserKey, setChooserKey] = useState(0);

  async function handleFile(file: File | undefined) {
    setError("");
    if (!file) return;
    try {
      if (!VIDEO_ACCEPT.split(",").includes(file.type)) {
        throw new Error("Only MP4, WEBM, or MOV videos are allowed");
      }
      if (file.size > VIDEO_MAX_BYTES) throw new Error("Video must be 50MB or smaller");
      const duration = await readVideoDuration(file);
      // Small tolerance: phone clips "10 seconds" long often report 10.0x s.
      if (!(duration <= VIDEO_MAX_SECONDS + 0.5)) {
        throw new Error(`Video must be ${VIDEO_MAX_SECONDS} seconds or shorter (this one is ${Math.round(duration)}s)`);
      }

      setUploading(true);
      const { signedUrl, publicUrl } = await startProductVideoUpload(file.type);
      const body = new FormData();
      body.append("cacheControl", "3600");
      body.append("", file);
      const res = await fetch(signedUrl, { method: "PUT", body, headers: { "x-upsert": "false" } });
      if (!res.ok) throw new Error("Video upload failed");
      setVideoUrl(publicUrl);
    } catch (err) {
      if (isNextNavigationSignal(err)) throw err;
      setError(err instanceof Error ? err.message : "Video upload failed");
    } finally {
      setUploading(false);
      setChooserKey((k) => k + 1);
    }
  }

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-6 space-y-3">
      <div className="flex items-center gap-2 text-brand-navy">
        <Video size={16} />
        <h3 className="text-sm font-semibold">Product Video</h3>
      </div>
      <input type="hidden" name="videoUrl" value={videoUrl} />
      {videoUrl ? (
        <div className="flex items-start gap-3">
          <video src={videoUrl} controls muted playsInline className="h-40 rounded-md border border-gray-200 bg-black" />
          <button
            type="button"
            onClick={() => setVideoUrl("")}
            className="flex items-center gap-1 text-xs font-semibold text-gray-500 hover:text-brand-red"
          >
            <Trash2 size={14} /> Remove
          </button>
        </div>
      ) : (
        <p className="text-xs text-gray-400">No video yet.</p>
      )}
      {error && <p className="text-xs text-brand-red">{error}</p>}
      <div>
        <label className="block text-xs font-medium text-gray-700 mb-1">
          {videoUrl ? "Replace video" : "Add a video"} (up to {VIDEO_MAX_SECONDS} seconds, MP4/WEBM/MOV)
        </label>
        <FileChooserInput
          key={chooserKey}
          accept={VIDEO_ACCEPT}
          disabled={uploading}
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
        {uploading && <p className="text-[11px] text-gray-500 mt-1">Uploading video...</p>}
        {!uploading && videoUrl !== (initialUrl ?? "") && (
          <p className="text-[11px] text-gray-400 mt-1">Click Save to apply the video change.</p>
        )}
      </div>
    </div>
  );
}

export function ProductForm({
  categories,
  action,
  submitLabel,
  productId,
  gstPercent,
  initial,
  showInventoryFields = false,
  showSku = false,
}: Props) {
  const [priceByPhoto, setPriceByPhoto] = useState(initial?.priceByPhoto ?? false);
  const [formError, setFormError] = useState("");
  const [mainCategoryId, setMainCategoryId] = useState(
    initial?.categoryId ?? categories.find((c) => !c.parentId)?.id ?? categories[0]?.id ?? "",
  );
  const [units, setUnits] = useState<UnitRow[]>(
    initial?.units?.length ? initial.units : [{ ...emptyUnit(), label: "Carton" }]
  );

  function updateUnit(i: number, patch: Partial<UnitRow>) {
    setUnits((prev) => prev.map((row, idx) => (idx === i ? { ...row, ...patch } : row)));
  }

  // Ticking GST on needs to immediately compute the incl.-GST fields from
  // whatever excl.-GST values are already there (e.g. Cost Price, typed
  // before GST was ticked) — otherwise those fields are stuck blank, since
  // they're locked/read-only and can't be typed into directly.
  function handleGstToggle(i: number, checked: boolean) {
    setUnits((prev) =>
      prev.map((row, idx) => {
        if (idx !== i) return row;
        if (!checked) return { ...row, gstApplicable: false };
        const next = { ...row, gstApplicable: true };
        const nextCostIncGst = calcIncGst(row.costPrice ?? "", gstPercent);
        const nextPrice = calcIncGst(row.priceExGst ?? "", gstPercent);
        if (nextCostIncGst) next.costPriceIncGst = nextCostIncGst;
        if (nextPrice) next.price = nextPrice;
        // Only a selling price typed so far: treat it as the GST-inclusive price.
        else if (row.price) next.priceExGst = calcExGst(row.price, gstPercent);
        return next;
      })
    );
  }

  function handlePriceExGstChange(i: number, value: string) {
    setUnits((prev) =>
      prev.map((row, idx) => {
        if (idx !== i) return row;
        const next = { ...row, priceExGst: value };
        const nextPrice = calcIncGst(value, gstPercent);
        if (nextPrice) next.price = nextPrice;
        return next;
      })
    );
  }

  // Typing the GST-inclusive selling price fills in the excl.-GST one.
  function handlePriceIncGstChange(i: number, value: string) {
    updateUnit(i, { price: value, priceExGst: calcExGst(value, gstPercent) });
  }

  function handleCostExGstChange(i: number, value: string) {
    setUnits((prev) =>
      prev.map((row, idx) => {
        if (idx !== i) return row;
        const next = { ...row, costPrice: value };
        const nextCostIncGst = calcIncGst(value, gstPercent);
        if (nextCostIncGst) next.costPriceIncGst = nextCostIncGst;
        return next;
      })
    );
  }

  return (
    <form
      action={action}
      onSubmit={(e) => {
        setFormError("");
        if (!priceByPhoto) return;
        const fd = new FormData(e.currentTarget);
        const priced = [...fd.getAll("imgPrice"), ...fd.getAll("newImgPrice")].some((v) => Number(v) > 0);
        if (!priced) {
          e.preventDefault();
          setFormError("Price by photo is on — give at least one photo a price (in Product Images above).");
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      }}
      className="space-y-6 max-w-4xl"
    >
      {priceByPhoto && <input type="hidden" name="priceByPhoto" value="on" />}
      {formError && (
        <p className="rounded-md border border-red-100 bg-red-50 px-3 py-2 text-sm text-brand-red">{formError}</p>
      )}
      <ProductImages initialImages={initial?.images ?? []} productId={productId} priceByPhoto={priceByPhoto} />
      <ProductVideo initialUrl={initial?.videoUrl ?? null} />

      <div className="bg-white border border-gray-200 rounded-lg p-6 space-y-4">
        <div className="flex items-center gap-2 text-brand-navy">
          <Info size={16} />
          <h3 className="text-sm font-semibold">Basic Information</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Product Name</label>
            <input name="name" defaultValue={initial?.name} required className={inputClass} />
          </div>
          {showSku && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">SKU</label>
              <input
                name="sku"
                defaultValue={initial?.sku}
                placeholder="Auto-generated (e.g. PC-005)"
                className={inputClass}
              />
              <p className="text-[11px] text-gray-400 mt-1">Leave blank to generate one from the category.</p>
            </div>
          )}
          <div className="sm:col-span-2 space-y-3">
            <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Main Category</label>
            <select
              name="categoryId"
              value={mainCategoryId}
              onChange={(e) => setMainCategoryId(e.target.value)}
              required
              className={inputClass}
            >
              {categories
                .filter((c) => !c.parentId)
                .flatMap((c) => [
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>,
                  ...categories
                    .filter((sub) => sub.parentId === c.id)
                    .map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {"    "}
                        {sub.name}
                      </option>
                    )),
                ])}
            </select>
            <p className="text-[11px] text-gray-400 mt-1">Used for the SKU code and reports.</p>
            </div>
            <ExtraCategoryPicker
              categories={categories}
              mainCategoryId={mainCategoryId}
              initialIds={initial?.extraCategoryIds ?? []}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Stock Badge</label>
            <select
              name="stockStatus"
              defaultValue={initial?.stockStatus ?? "IN_STOCK"}
              className={inputClass}
            >
              <option value="IN_STOCK">In Stock</option>
              <option value="NEW_STOCK">New Stock</option>
              <option value="LOW_STOCK">Low Stock</option>
              <option value="OUT_OF_STOCK">Out of Stock</option>
            </select>
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
          <textarea name="description" defaultValue={initial?.description} rows={3} className={inputClass} />
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-lg p-6 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-brand-navy">
            <Tag size={16} />
            <h3 className="text-sm font-semibold">Pricing</h3>
          </div>
          {!priceByPhoto && (
            <button
              type="button"
              onClick={() => setUnits((u) => [...u, emptyUnit()])}
              className="flex items-center gap-1 text-brand-green text-xs font-semibold hover:text-brand-green-dark"
            >
              <Plus size={14} /> Add Unit
            </button>
          )}
        </div>
        <div role="radiogroup" aria-label="How is this product priced?" className="grid grid-cols-2 gap-2 sm:max-w-md">
          {[
            { photo: false, title: "Price by unit", sub: "Carton, dozen, packet… each with a price" },
            { photo: true, title: "Price by photo", sub: "Each photo (flavour, colour, size) has its own price" },
          ].map((opt) => (
            <button
              key={opt.title}
              type="button"
              role="radio"
              aria-checked={priceByPhoto === opt.photo}
              onClick={() => setPriceByPhoto(opt.photo)}
              className={`rounded-lg border px-3 py-2 text-left ${
                priceByPhoto === opt.photo
                  ? "border-brand-green bg-brand-green/5 ring-1 ring-brand-green"
                  : "border-gray-200 hover:border-gray-300"
              }`}
            >
              <span className="block text-sm font-semibold text-gray-800">{opt.title}</span>
              <span className="block text-[11px] text-gray-500">{opt.sub}</span>
            </button>
          ))}
        </div>
        {priceByPhoto && (
          <div className="rounded-md bg-brand-green/5 px-3 py-2 text-xs text-gray-600 space-y-1">
            <p>
              Set each photo&apos;s price in <span className="font-semibold">Product Images</span> above. Customers
              pay the price of the photo they pick; a photo left blank uses the lowest photo price.
            </p>
            {units.length > 1 && (
              <p className="font-semibold text-amber-700">
                Only the first unit ({units[0]?.label || "Each"}) is kept when you save in this mode.
              </p>
            )}
          </div>
        )}
        <UnitDetailsWrapper collapsed={priceByPhoto} summary={`Unit: ${units[0]?.label || "Each"}${units[0]?.packSize ? ` · ${units[0].packSize}` : ""} · ${units[0]?.gstApplicable ? "With GST" : "No GST"}`}>
        <p className="text-[11px] text-gray-400 -mt-1">
          Choose <span className="font-semibold">With GST</span> or <span className="font-semibold">No GST</span> for
          each unit. GST rate is {gstPercent}%, set shop-wide in{" "}
          <a href="/admin/settings" className="text-brand-green hover:underline">
            Settings
          </a>
          .
        </p>
        {gstPercent === 0 && units.some((u) => u.gstApplicable) && (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700">
            The GST rate is 0%, so &quot;With GST&quot; adds nothing. Set your GST rate in{" "}
            <a href="/admin/settings" className="font-semibold underline">
              Settings
            </a>{" "}
            first.
          </p>
        )}
        <div className="overflow-x-auto -mx-2 px-2">
          <table className="w-full text-sm min-w-[880px] border-collapse">
            <thead>
              <tr className="text-left text-gray-400 text-xs border-b border-gray-100">
                <th className="font-normal pb-2 pr-2">Label</th>
                <th className="font-normal pb-2 pr-2">Pack Size</th>
                <th className="font-normal pb-2 pr-2 w-40">GST</th>
                <th className="font-normal pb-2 pr-2 w-36">Cost Price</th>
                {!priceByPhoto && <th className="font-normal pb-2 pr-2 w-36">Selling Price</th>}
                <th className="font-normal pb-2 w-8"></th>
              </tr>
            </thead>
            <tbody>
              {(priceByPhoto ? units.slice(0, 1) : units).map((u, i) => (
                <tr key={i} className="border-b border-gray-50 last:border-0">
                  <td className="py-2 pr-2 align-top">
                    {u.id && <input type="hidden" name="unitId" value={u.id} />}
                    <input
                      name="unitLabel"
                      placeholder={priceByPhoto ? "Each" : "e.g. Carton"}
                      defaultValue={u.label}
                      required={!priceByPhoto}
                      className={inputClass}
                    />
                  </td>
                  <td className="py-2 pr-2 align-top">
                    <input
                      name="unitPackSize"
                      placeholder="e.g. 24 X 200ML"
                      defaultValue={u.packSize}
                      className={inputClass}
                    />
                  </td>
                  <td className="py-2 pr-2 align-top">
                    {u.gstApplicable && <input type="hidden" name={`unitGstApplicable_${i}`} value="on" />}
                    <div role="radiogroup" aria-label="GST" className="grid grid-cols-2 rounded-md border border-gray-300 p-0.5 text-xs font-semibold">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={!u.gstApplicable}
                        onClick={() => handleGstToggle(i, false)}
                        className={`rounded px-2 py-1.5 whitespace-nowrap ${
                          !u.gstApplicable ? "bg-gray-700 text-white" : "text-gray-500 hover:bg-gray-50"
                        }`}
                      >
                        No GST
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={!!u.gstApplicable}
                        onClick={() => handleGstToggle(i, true)}
                        className={`rounded px-2 py-1.5 whitespace-nowrap ${
                          u.gstApplicable ? "bg-brand-green text-white" : "text-gray-500 hover:bg-gray-50"
                        }`}
                      >
                        With GST
                      </button>
                    </div>
                    <p className="mt-1 text-[10px] text-gray-400">
                      {u.gstApplicable ? `${gstPercent}% GST included in price` : "Price has no GST"}
                    </p>
                  </td>
                  <td className="py-2 pr-2 align-top">
                    {u.gstApplicable ? (
                      <div className="space-y-1">
                        <input
                          name="unitCostPrice"
                          type="number"
                          step="0.01"
                          min={0}
                          placeholder="Excl. GST"
                          value={u.costPrice ?? ""}
                          onChange={(e) => handleCostExGstChange(i, e.target.value)}
                          className={inputClass}
                        />
                        <input
                          name={`unitCostPriceIncGst_${i}`}
                          type="number"
                          step="0.01"
                          min={0}
                          readOnly
                          title="Computed from Cost Price (excl. GST) and the GST rate in Settings"
                          placeholder="Incl. GST"
                          value={u.costPriceIncGst ?? ""}
                          className={`${inputClass} bg-gray-100 text-gray-600 cursor-not-allowed`}
                        />
                      </div>
                    ) : (
                      <input
                        name="unitCostPrice"
                        type="number"
                        step="0.01"
                        min={0}
                        placeholder="0.00"
                        value={u.costPrice ?? ""}
                        onChange={(e) => updateUnit(i, { costPrice: e.target.value })}
                        className={inputClass}
                      />
                    )}
                  </td>
                  {priceByPhoto ? (
                    // Kept in step with the photo prices on save.
                    <td className="hidden">
                      <input type="hidden" name="unitPrice" value={u.price || "0"} />
                    </td>
                  ) : (
                  <td className="py-2 pr-2 align-top">
                    {u.gstApplicable ? (
                      <div className="space-y-1">
                        <input
                          name={`unitPriceExGst_${i}`}
                          type="number"
                          step="0.01"
                          min={0}
                          placeholder="Excl. GST"
                          value={u.priceExGst ?? ""}
                          onChange={(e) => handlePriceExGstChange(i, e.target.value)}
                          className={inputClass}
                        />
                        <input
                          name="unitPrice"
                          type="number"
                          step="0.01"
                          min={0}
                          placeholder="Incl. GST"
                          title="Price the customer pays, GST included"
                          value={u.price}
                          onChange={(e) => handlePriceIncGstChange(i, e.target.value)}
                          required
                          className={inputClass}
                        />
                      </div>
                    ) : (
                      <input
                        name="unitPrice"
                        type="number"
                        step="0.01"
                        min={0}
                        placeholder="0.00"
                        value={u.price}
                        onChange={(e) => updateUnit(i, { price: e.target.value })}
                        required
                        className={inputClass}
                      />
                    )}
                  </td>
                  )}
                  <td className="py-2 pt-4 align-top text-right">
                    <button
                      type="button"
                      onClick={() => setUnits((prev) => prev.filter((_, idx) => idx !== i))}
                      disabled={units.length === 1 || priceByPhoto}
                      title="Remove unit"
                      className="text-gray-300 hover:text-brand-red disabled:opacity-30 disabled:hover:text-gray-300"
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </UnitDetailsWrapper>
      </div>

      {showInventoryFields && (
        <div className="bg-white border border-gray-200 rounded-lg p-6 space-y-4">
          <div className="flex items-center gap-2 text-brand-navy">
            <Boxes size={16} />
            <h3 className="text-sm font-semibold">Inventory</h3>
          </div>
          <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Opening Stock Quantity</label>
            <input
              name="quantityOnHand"
              type="number"
              defaultValue={initial?.quantityOnHand ?? 0}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Low Stock Threshold</label>
            <input
              name="lowStockThreshold"
              type="number"
              defaultValue={initial?.lowStockThreshold ?? 10}
              className={inputClass}
            />
          </div>
          </div>
        </div>
      )}

      <SubmitButton
        pendingLabel="Saving..."
        className="bg-brand-green hover:bg-brand-green-dark text-white font-semibold px-6 py-2.5 rounded disabled:opacity-60"
      >
        {submitLabel}
      </SubmitButton>
    </form>
  );
}
