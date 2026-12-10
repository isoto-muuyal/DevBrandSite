import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { RotateCcw, Upload } from "lucide-react";
import { DEFAULT_HERO_MEDIA, MEDIA_LIMITS, isSafeImageUrl, type HeroMedia } from "@shared/site-content";
import { uploadAdminImage } from "@/lib/admin-upload";

/** Desktop banner box (max-w-6xl minus padding x sm:h-52); the stage mirrors its aspect ratio. */
const BANNER_WIDTH_PX = 1088;
const BANNER_HEIGHT_PX = 208;

type ImageKey = "bannerUrl" | "profileUrl" | "sideImageUrl";
type NumberKey = keyof typeof MEDIA_LIMITS;

function clampTo(key: NumberKey, value: number) {
  const { min, max } = MEDIA_LIMITS[key];
  return Math.round(Math.min(max, Math.max(min, value)) * 10) / 10;
}

function ImageField({
  label,
  value,
  defaultValue,
  onChange,
  onError,
}: {
  label: string;
  value: string;
  defaultValue: string;
  onChange: (url: string) => void;
  onError: (message: string) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [urlDraft, setUrlDraft] = useState<string | null>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadAdminImage(file);
      onChange(uploaded.path);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to upload image");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const commitUrl = () => {
    if (urlDraft === null) return;
    const next = urlDraft.trim();
    if (next && isSafeImageUrl(next)) {
      onChange(next);
    } else if (next) {
      onError("Image URL must start with / or https://");
    }
    setUrlDraft(null);
  };

  return (
    <div className="flex gap-3">
      <img src={value} alt="" className="h-14 w-20 shrink-0 rounded border border-gray-200 bg-gray-100 object-cover" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium">{label}</span>
          <div className="flex gap-1">
            <button
              className="inline-flex items-center gap-1 rounded border border-gray-300 px-2 py-1 text-xs hover:bg-gray-100 disabled:opacity-50"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              type="button"
            >
              <Upload className="h-3 w-3" /> {uploading ? "Uploading..." : "Upload"}
            </button>
            {value !== defaultValue && (
              <button
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-blue-600 hover:bg-blue-50"
                onClick={() => onChange(defaultValue)}
                type="button"
              >
                <RotateCcw className="h-3 w-3" /> default
              </button>
            )}
          </div>
        </div>
        <input
          className="w-full rounded border border-gray-300 px-2 py-1 font-mono text-xs"
          type="text"
          value={urlDraft ?? value}
          onChange={(e) => setUrlDraft(e.target.value)}
          onBlur={commitUrl}
          onKeyDown={(e) => {
            if (e.key === "Enter") commitUrl();
          }}
          aria-label={`${label} URL`}
        />
        <input
          ref={fileInputRef}
          className="hidden"
          type="file"
          accept="image/*"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
      </div>
    </div>
  );
}

function Slider({
  label,
  field,
  value,
  onChange,
  unit,
}: {
  label: string;
  field: NumberKey;
  value: number;
  onChange: (value: number) => void;
  unit: string;
}) {
  const { min, max } = MEDIA_LIMITS[field];
  return (
    <label className="block text-xs">
      <span className="mb-0.5 flex justify-between text-gray-600">
        {label}
        <span className="font-mono">
          {Math.round(value)}
          {unit}
        </span>
      </span>
      <input
        className="w-full"
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

export default function HeroMediaEditor({
  value,
  onChange,
  onError,
}: {
  value: HeroMedia;
  onChange: (next: HeroMedia) => void;
  onError: (message: string) => void;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const set = <K extends keyof HeroMedia>(key: K, next: HeroMedia[K]) => onChange({ ...value, [key]: next });
  const setNumber = (key: NumberKey, next: number) => set(key, clampTo(key, next));

  const moveTo = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    onChange({
      ...value,
      profileX: clampTo("profileX", ((clientX - rect.left) / rect.width) * 100),
      profileY: clampTo("profileY", ((clientY - rect.top) / rect.height) * 100),
    });
  };

  const onPointerDown = (event: PointerEvent<HTMLImageElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const onPointerMove = (event: PointerEvent<HTMLImageElement>) => {
    if (dragging) moveTo(event.clientX, event.clientY);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLImageElement>) => {
    const step = event.shiftKey ? 5 : 1;
    const moves: Record<string, [NumberKey, number]> = {
      ArrowLeft: ["profileX", -step],
      ArrowRight: ["profileX", step],
      ArrowUp: ["profileY", -step],
      ArrowDown: ["profileY", step],
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    setNumber(move[0], value[move[0]] + move[1]);
  };

  // Reserve room under the stage when the photo hangs below the banner.
  const overhangPercent = Math.max(
    0,
    value.profileY + ((value.profileSize / 2) / BANNER_HEIGHT_PX) * 100 - 100,
  );

  return (
    <div className="rounded-lg border border-gray-300 p-4">
      <h2 className="mb-1 font-semibold">Header images</h2>
      <p className="mb-3 text-xs text-gray-500">
        Drag the profile photo on the banner (or focus it and use arrow keys). Layout shown at desktop size.
      </p>

      <div style={{ paddingBottom: `${(overhangPercent / 100) * (BANNER_HEIGHT_PX / BANNER_WIDTH_PX) * 100}%` }}>
        <div
          ref={stageRef}
          className="relative w-full select-none"
          style={{ aspectRatio: `${BANNER_WIDTH_PX} / ${BANNER_HEIGHT_PX}` }}
        >
          <img
            src={value.bannerUrl}
            alt=""
            className="absolute inset-0 h-full w-full rounded-lg object-cover shadow"
            style={{ objectPosition: `50% ${value.bannerFocusY}%` }}
            draggable={false}
          />
          <img
            src={value.profileUrl}
            alt="Profile photo position"
            className={`absolute aspect-square -translate-x-1/2 -translate-y-1/2 touch-none rounded-full border-2 border-white object-cover shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              dragging ? "cursor-grabbing ring-2 ring-blue-500" : "cursor-grab"
            }`}
            style={{
              left: `${value.profileX}%`,
              top: `${value.profileY}%`,
              width: `${(value.profileSize / BANNER_WIDTH_PX) * 100}%`,
            }}
            draggable={false}
            tabIndex={0}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={() => setDragging(false)}
            onPointerCancel={() => setDragging(false)}
            onKeyDown={onKeyDown}
          />
        </div>
      </div>

      <div className="mt-3 grid gap-x-4 gap-y-2 sm:grid-cols-2">
        <Slider label="Photo horizontal" field="profileX" value={value.profileX} onChange={(v) => setNumber("profileX", v)} unit="%" />
        <Slider label="Photo vertical" field="profileY" value={value.profileY} onChange={(v) => setNumber("profileY", v)} unit="%" />
        <Slider label="Photo size" field="profileSize" value={value.profileSize} onChange={(v) => setNumber("profileSize", v)} unit="px" />
        <Slider
          label="Banner crop (top ↔ bottom)"
          field="bannerFocusY"
          value={value.bannerFocusY}
          onChange={(v) => setNumber("bannerFocusY", v)}
          unit="%"
        />
      </div>
      {(value.profileX !== DEFAULT_HERO_MEDIA.profileX ||
        value.profileY !== DEFAULT_HERO_MEDIA.profileY ||
        value.profileSize !== DEFAULT_HERO_MEDIA.profileSize ||
        value.bannerFocusY !== DEFAULT_HERO_MEDIA.bannerFocusY) && (
        <button
          className="mt-2 inline-flex items-center gap-1 text-xs text-blue-600 hover:underline"
          onClick={() =>
            onChange({
              ...value,
              profileX: DEFAULT_HERO_MEDIA.profileX,
              profileY: DEFAULT_HERO_MEDIA.profileY,
              profileSize: DEFAULT_HERO_MEDIA.profileSize,
              bannerFocusY: DEFAULT_HERO_MEDIA.bannerFocusY,
            })
          }
          type="button"
        >
          <RotateCcw className="h-3 w-3" /> Reset position &amp; crop
        </button>
      )}

      <div className="mt-4 space-y-3 border-t border-gray-100 pt-3">
        <ImageField
          label="Banner"
          value={value.bannerUrl}
          defaultValue={DEFAULT_HERO_MEDIA.bannerUrl}
          onChange={(url) => set("bannerUrl", url)}
          onError={onError}
        />
        <ImageField
          label="Profile photo"
          value={value.profileUrl}
          defaultValue={DEFAULT_HERO_MEDIA.profileUrl}
          onChange={(url) => set("profileUrl", url)}
          onError={onError}
        />
        <ImageField
          label="Side image"
          value={value.sideImageUrl}
          defaultValue={DEFAULT_HERO_MEDIA.sideImageUrl}
          onChange={(url) => set("sideImageUrl", url)}
          onError={onError}
        />
      </div>
    </div>
  );
}
