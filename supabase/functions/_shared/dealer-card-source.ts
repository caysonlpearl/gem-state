export function isAutoManagerCardPhoto(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.origin === "https://automanager.blob.core.windows.net" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      /^\/wmphotos\/\d{1,12}\/[a-f0-9]{32}\/[a-f0-9]{1,64}_800_overlay\.jpg$/i.test(url.pathname)
    );
  } catch {
    return false;
  }
}
