/** Fullscreen with landscape lock. iPhone Safari offers neither to web pages, so this can be absent. */
export function fullscreenAvailable() {
  return Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled);
}

export function isFullscreen() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

/** Resolves true if fullscreen was entered. */
export async function enterFullscreen(element) {
  const request = element.requestFullscreen ?? element.webkitRequestFullscreen;
  if (!request || !fullscreenAvailable()) return false;
  try {
    await request.call(element, { navigationUI: 'hide' });
  } catch {
    return false;                              // refused by the browser or an embedding page
  }
  if (matchMedia('(pointer: coarse)').matches && screen.orientation?.lock) {
    // Only Android Chrome allows this; elsewhere the player simply turns the phone.
    await screen.orientation.lock('landscape').catch(() => undefined);
  }
  return true;
}

export async function exitFullscreen() {
  const exit = document.exitFullscreen ?? document.webkitExitFullscreen;
  await exit?.call(document);
}
