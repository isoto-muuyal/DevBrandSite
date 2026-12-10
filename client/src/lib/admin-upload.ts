export type UploadedImage = {
  alt: string;
  path: string;
};

/** Uploads an image through the admin image endpoint and returns its public path. */
export async function uploadAdminImage(file: File): Promise<UploadedImage> {
  const formData = new FormData();
  formData.append("image", file);

  const response = await fetch("/api/admin/blog-images", {
    method: "POST",
    body: formData,
    credentials: "include",
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || "Failed to upload image");
  }

  return (await response.json()) as UploadedImage;
}
