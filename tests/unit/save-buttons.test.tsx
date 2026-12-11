import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const saveProject = vi.fn(async () => ({ ok: true, id: "x", message: "" }));
const saveProjectImages = vi.fn(async () => ({ ok: true }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/app/(admin)/admin/projects/actions", () => ({
  saveProject,
  deleteProject: vi.fn(),
}));
vi.mock("@/app/(admin)/admin/projects/[id]/images/actions", () => ({
  saveProjectImages,
  createImageUpload: vi.fn(),
  discardUploads: vi.fn(),
}));

const { ProjectEditor } =
  await import("@/components/admin/projects/project-editor");
const { ImagesEditor } =
  await import("@/components/admin/projects/images-editor");

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("project editor Save changes", () => {
  it("is aria-disabled, focusable and explained when nothing changed", () => {
    render(<ProjectEditor project={null} />);
    const button = screen.getByRole("button", { name: "Save changes" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.hasAttribute("disabled")).toBe(false);
    button.focus();
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute("aria-describedby")).toBe("pe-save-status");
    expect(document.getElementById("pe-save-status")?.textContent).toBe(
      "No changes to save",
    );
    fireEvent.click(button);
    expect(saveProject).not.toHaveBeenCalled();
  });

  it("turns on once a field changes, and saves", () => {
    render(<ProjectEditor project={null} />);
    fireEvent.change(screen.getByLabelText("Title", { exact: true }), {
      target: { value: "A title" },
    });
    const button = screen.getByRole("button", { name: "Save changes" });
    expect(button.hasAttribute("aria-disabled")).toBe(false);
    expect(screen.queryByText("No changes to save")).toBeNull();
    expect(screen.getByText("Unsaved changes.")).toBeTruthy();
    fireEvent.click(button);
    expect(saveProject).toHaveBeenCalledOnce();
  });
});

describe("images screen Save", () => {
  const image = {
    id: "0b7a8f2e-3c4d-4e5f-8a9b-0c1d2e3f4a5b",
    storage_path: "projects/p/one.webp",
    alt: "A screenshot",
    caption: null,
    width: 800,
    height: 600,
    sort_order: 1,
  };

  it("is aria-disabled and explained when nothing changed", () => {
    render(<ImagesEditor projectId="p" title="Project" images={[image]} />);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.hasAttribute("disabled")).toBe(false);
    expect(document.getElementById("ie-save-status")?.textContent).toBe(
      "No changes to save",
    );
    fireEvent.click(button);
    expect(saveProjectImages).not.toHaveBeenCalled();
  });

  it("turns on once an alt text changes", () => {
    render(<ImagesEditor projectId="p" title="Project" images={[image]} />);
    fireEvent.change(screen.getByLabelText("Alt text (required)"), {
      target: { value: "A new description" },
    });
    const button = screen.getByRole("button", { name: "Save" });
    expect(button.hasAttribute("aria-disabled")).toBe(false);
    expect(screen.queryByText("No changes to save")).toBeNull();
  });
});
