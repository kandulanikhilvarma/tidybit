import { FileLoader } from 'three';
import { create } from 'zustand';

/** Bytes in each model, once unpacked. A test compares them with the files. */
export const MODEL_BYTES: Readonly<Record<string, number>> = {
  '/assets/kitchen.glb': 2307132,
  '/assets/bit.glb': 1502472,
};
const ALL_BYTES = Object.values(MODEL_BYTES).reduce((sum, bytes) => sum + bytes);

/** How much of the models is in, from 0 to 1. */
export const loadedPart = (arrived: Readonly<Record<string, number>>) =>
  Object.entries(MODEL_BYTES).reduce((sum, [url, bytes]) => sum + Math.min(arrived[url] ?? 0, bytes), 0) / ALL_BYTES;

export const useLoading = create<{ part: number }>(() => ({ part: 0 }));

/**
 * Follows the models as they arrive. It has to run before anything asks for one, so main.tsx imports it first.
 * The server sends them packed without saying how long they are, so the sizes above stand in for that.
 */
const arrived: Record<string, number> = {};
const { load } = FileLoader.prototype;
FileLoader.prototype.load = function (url, onLoad, onProgress, onError) {
  return load.call(this, url, onLoad, (event) => {
    arrived[url] = event.loaded;
    useLoading.setState({ part: loadedPart(arrived) });
    onProgress?.(event);
  }, onError);
};
