"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  createImageUpload,
  discardUploads,
  saveProjectImages,
} from "@/app/(admin)/admin/projects/[id]/images/actions";
import {
  iconButton,
  primaryButton,
  secondaryButton,
} from "@/components/admin/admin-header";
import { TextField } from "@/components/admin/fields";
import {
  BackIcon,
  DownIcon,
  PlusIcon,
  TrashIcon,
  UpIcon,
  UploadIcon,
} from "@/components/admin/icons";
import { Toast, useToast } from "@/components/admin/toast";
import { GuardedLink, UnsavedGuard } from "@/components/admin/unsaved-guard";
import { TOAST } from "@/lib/admin/messages";
import type { AdminImage } from "@/lib/admin/projects";
import { publicStorageUrl } from "@/lib/content/storage";
import { env } from "@/lib/env";
import { IMAGE_TYPES, MESSAGES } from "@/lib/validation/admin";

type Item = {
  key: string;
  id?: string;
  storage_path: string;
  alt: string;
  caption: string;
  width: number;
  height: number;
  /** Local copy of a file uploaded on this screen, shown until saved. */
  objectUrl?: string;
};

type Upload = {
  key: string;
  name: string;
  position: number;
  total: number;
  before: number;
  after: number | null;
  progress: number;
};

const ACCEPT = IMAGE_TYPES.join(",");

function toItem(image: AdminImage): Item {
  return {
    key: image.id,
    id: image.id,
    storage_path: image.storage_path,
    alt: image.alt,
    caption: image.caption ?? "",
    width: image.width,
    height: image.height,
  };
}

// What is saved; objectUrl and key are only for this screen.
const comparable = (items: Item[]) =>
  JSON.stringify(
    items.map(({ id, storage_path, alt, caption }) => ({
      id,
      storage_path,
      alt,
      caption,
    })),
  );

export function formatBytes(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

// Shrinks a photo on the phone before upload (FR-6.2). The web worker is off:
// in worker mode the library loads a copy of itself from a CDN, and the admin
// sends nothing to third parties.
async function compress(file: File): Promise<File> {
  const { default: imageCompression } =
    await import("browser-image-compression");
  const compressed = await imageCompression(file, {
    maxSizeMB: 1,
    maxWidthOrHeight: 2400,
    useWebWorker: false,
    fileType: file.type,
  });
  return new File([compressed], file.name, { type: file.type });
}

async function dimensions(file: File) {
  const bitmap = await createImageBitmap(file);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
}

// Straight to Storage with the signed URL (never through a Vercel function);
// XHR rather than fetch, for the progress bar.
function put(
  signedUrl: string,
  file: File,
  onProgress: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", signedUrl);
    xhr.setRequestHeader("content-type", file.type);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.setRequestHeader("apikey", env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(`upload failed (${xhr.status})`));
    xhr.onerror = () => reject(new Error("upload failed"));
    xhr.send(file);
  });
}

// AdminImages (docs/design/source/admin; FR-6.2). The whole list is saved at
// once, so order, alt text, captions, replacements and deletions land
// together or not at all.
export function ImagesEditor({
  projectId,
  title,
  images,
}: {
  projectId: string;
  title: string;
  images: AdminImage[];
}) {
  const router = useRouter();
  const [baseline, setBaseline] = useState(() => images.map(toItem));
  const [items, setItems] = useState(baseline);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [saving, startSaving] = useTransition();
  const [toast, showToast] = useToast();
  const addInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const replaceKey = useRef<string | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  // Moves focus to the first missing alt text once React has marked it.
  const focusFirstError = useRef(false);
  useEffect(() => {
    if (!focusFirstError.current) return;
    focusFirstError.current = false;
    listRef.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"]')
      ?.focus();
  }, [errors]);
  // Files uploaded on this screen but not saved yet, removed if Favour leaves.
  const uploaded = useRef(new Set<string>());

  const dirty = useMemo(
    () => uploads.length > 0 || comparable(items) !== comparable(baseline),
    [items, baseline, uploads],
  );

  async function uploadFiles(files: File[], replacing: string | null) {
    showToast(null);
    for (const [index, original] of files.entries()) {
      if (!(IMAGE_TYPES as readonly string[]).includes(original.type)) {
        showToast({ kind: "error", message: TOAST.saveFailed });
        continue;
      }
      const key = crypto.randomUUID();
      const upload: Upload = {
        key,
        name: original.name,
        position: index + 1,
        total: files.length,
        before: original.size,
        after: null,
        progress: 0,
      };
      const update = (patch: Partial<Upload>) =>
        setUploads((current) =>
          current.map((item) =>
            item.key === key ? { ...item, ...patch } : item,
          ),
        );
      setUploads((current) => [...current, upload]);
      try {
        const file = await compress(original);
        update({ after: file.size });
        const size = await dimensions(file);
        const target = await createImageUpload(projectId, {
          type: file.type,
          size: file.size,
        });
        if (!target.ok) throw new Error(target.error);
        await put(target.signedUrl, file, (progress) => update({ progress }));
        uploaded.current.add(target.path);
        const fresh = {
          storage_path: target.path,
          width: size.width,
          height: size.height,
          objectUrl: URL.createObjectURL(file),
        };
        setItems((current) =>
          replacing
            ? current.map((item) =>
                item.key === replacing ? { ...item, ...fresh } : item,
              )
            : [...current, { key, alt: "", caption: "", ...fresh }],
        );
      } catch (error) {
        console.error(error);
        showToast({ kind: "error", message: TOAST.saveFailed });
      } finally {
        setUploads((current) => current.filter((item) => item.key !== key));
      }
    }
  }

  function move(index: number, by: -1 | 1) {
    setItems((current) => {
      const next = [...current];
      [next[index], next[index + by]] = [next[index + by], next[index]];
      return next;
    });
    setErrors({});
  }

  function save() {
    if (!dirty) return;
    const missing: Record<number, string> = {};
    items.forEach((item, index) => {
      if (!item.alt.trim()) missing[index] = MESSAGES.alt;
    });
    setErrors(missing);
    if (Object.keys(missing).length > 0) {
      focusFirstError.current = true;
      return;
    }
    showToast(null);
    startSaving(async () => {
      const result = await saveProjectImages(
        projectId,
        items.map(({ id, storage_path, alt, caption, width, height }) => ({
          ...(id ? { id } : {}),
          storage_path,
          alt,
          caption,
          width,
          height,
        })),
      );
      if (!result.ok) {
        const fields: Record<number, string> = {};
        for (const [key, message] of Object.entries(result.fieldErrors ?? {})) {
          const index = Number(key.split(".")[0]);
          if (key.endsWith(".alt") && !Number.isNaN(index))
            fields[index] = message;
        }
        setErrors(fields);
        focusFirstError.current = Object.keys(fields).length > 0;
        showToast({ kind: "error", message: result.error ?? TOAST.saveFailed });
        return;
      }
      // Files uploaded and then replaced again before saving are not used.
      const kept = new Set(items.map((item) => item.storage_path));
      const orphans = [...uploaded.current].filter((path) => !kept.has(path));
      uploaded.current.clear();
      if (orphans.length > 0) void discardUploads(projectId, orphans);
      setBaseline(items);
      // Back to the project editor (decided 5 Dec 2026). This also means the
      // images screen always starts from the server's list, with every
      // image's id: staying here after a save once sent saved images again
      // without ids, which deleted their files.
      router.push(
        `/admin/projects/${projectId}?saved=${encodeURIComponent(TOAST.imagesSaved)}`,
      );
    });
  }

  const label = (index: number) =>
    index === 0 ? "Cover image" : `Image ${index + 1}`;
  const lower = (index: number) =>
    index === 0 ? "cover image" : `image ${index + 1}`;

  return (
    <UnsavedGuard
      dirty={dirty && !saving}
      name={title}
      onDiscard={() => {
        const paths = [...uploaded.current];
        if (paths.length > 0) void discardUploads(projectId, paths);
      }}
    >
      <header className="flex items-center gap-3 border-b border-line bg-ground px-4 py-3">
        <GuardedLink
          href={`/admin/projects/${projectId}`}
          aria-label={`Back to ${title}`}
          className={iconButton}
        >
          <BackIcon />
        </GuardedLink>
        <h1 className="flex-1 truncate text-xl font-bold tracking-[-0.01em]">
          {title} images
        </h1>
      </header>

      <main
        id="main"
        tabIndex={-1}
        className="flex flex-col gap-4 px-4 pt-5 pb-[170px] outline-none"
      >
        <p className="text-[15px] leading-normal text-muted">
          The first image is the cover on cards. Up to 10 MB each; images are
          shrunk on your phone before they upload.
        </p>
        <ol ref={listRef} className="flex flex-col gap-3.5">
          {items.map((item, index) => (
            <li
              key={item.key}
              className={`flex flex-col gap-3.5 rounded-[18px] border bg-surface p-4 ${
                errors[index] ? "border-danger" : "border-line"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-base font-bold">{label(index)}</span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    aria-label={`Move ${label(index)} up`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                    className={iconButton}
                  >
                    <UpIcon />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${label(index)} down`}
                    disabled={index === items.length - 1}
                    onClick={() => move(index, 1)}
                    className={iconButton}
                  >
                    <DownIcon />
                  </button>
                </div>
              </div>
              {/* The alt text below describes it; this copy is decorative. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={
                  item.objectUrl ??
                  publicStorageUrl("project-images", item.storage_path)
                }
                alt=""
                width={item.width}
                height={item.height}
                className="h-[150px] w-full rounded-sm border border-line bg-ground object-contain"
              />
              <TextField
                id={`im-${item.key}-alt`}
                label="Alt text (required)"
                value={item.alt}
                maxLength={200}
                onChange={(event) =>
                  setItems((current) =>
                    current.map((entry) =>
                      entry.key === item.key
                        ? { ...entry, alt: event.target.value }
                        : entry,
                    ),
                  )
                }
                hint="What a screen reader should say."
                error={errors[index]}
              />
              <TextField
                id={`im-${item.key}-cap`}
                label="Caption (optional)"
                value={item.caption}
                maxLength={200}
                onChange={(event) =>
                  setItems((current) =>
                    current.map((entry) =>
                      entry.key === item.key
                        ? { ...entry, caption: event.target.value }
                        : entry,
                    ),
                  )
                }
              />
              <div className="flex gap-2.5">
                <button
                  type="button"
                  className={`${secondaryButton} flex-1`}
                  onClick={() => {
                    replaceKey.current = item.key;
                    replaceInput.current?.click();
                  }}
                >
                  <UploadIcon />
                  Replace
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${lower(index)}`}
                  onClick={() =>
                    setItems((current) =>
                      current.filter((entry) => entry.key !== item.key),
                    )
                  }
                  className={`${iconButton} size-[52px] border-danger text-danger`}
                >
                  <TrashIcon />
                </button>
              </div>
            </li>
          ))}
          {uploads.map((upload) => (
            <li
              key={upload.key}
              className="flex flex-col gap-2.5 rounded-[18px] border border-line bg-surface p-4"
            >
              <div className="flex justify-between gap-3 text-[15px]">
                <span className="truncate font-bold">{upload.name}</span>
                <span className="flex-none text-muted">
                  {upload.position} of {upload.total}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label={`Uploading ${upload.name}`}
                aria-valuenow={upload.progress}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2 overflow-hidden rounded-full bg-line"
              >
                <div
                  className="h-full bg-accent-fill"
                  style={{ width: `${upload.progress}%` }}
                />
              </div>
              {upload.after !== null ? (
                <p className="text-sm text-muted">
                  Compressed from {formatBytes(upload.before)} to{" "}
                  {formatBytes(upload.after)}. Uploading.
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      </main>

      <input
        ref={addInput}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        data-testid="add-images-input"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          void uploadFiles(files, null);
        }}
      />
      <input
        ref={replaceInput}
        type="file"
        accept={ACCEPT}
        hidden
        data-testid="replace-image-input"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])].slice(0, 1);
          event.target.value = "";
          void uploadFiles(files, replaceKey.current);
        }}
      />

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface">
        <div className="mx-auto flex max-w-[560px] flex-col gap-2.5 px-4 pt-3 pb-6">
          <Toast toast={toast} />
          {dirty ? null : (
            <p id="ie-save-status" className="text-[13px] text-muted">
              No changes to save
            </p>
          )}
          <div className="flex gap-2.5">
            <button
              type="button"
              className={`${secondaryButton} flex-1`}
              onClick={() => addInput.current?.click()}
            >
              <PlusIcon />
              Add images
            </button>
            <button
              type="button"
              disabled={saving || uploads.length > 0}
              // aria-disabled keeps it focusable, with its reason read out.
              aria-disabled={!dirty || undefined}
              aria-describedby={dirty ? undefined : "ie-save-status"}
              onClick={save}
              className={`${primaryButton} flex-1`}
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </UnsavedGuard>
  );
}
