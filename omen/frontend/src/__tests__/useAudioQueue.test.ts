import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAudioQueue } from "../useAudioQueue";

class FakeAudio {
  static instances: FakeAudio[] = [];
  static failPlay = false;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  src: string;
  constructor(src: string) {
    this.src = src;
    FakeAudio.instances.push(this);
  }
  play() {
    return FakeAudio.failPlay ? Promise.reject(new Error("nope")) : Promise.resolve();
  }
  pause() {}
}

const chunk = (seq: number) => ({
  seq,
  data_base64: btoa(`s${seq}`),
  media_type: "audio/mpeg",
  text: `s${seq}`,
  provider: "test",
  voice_id: "v",
});

describe("useAudioQueue", () => {
  beforeEach(() => {
    FakeAudio.instances = [];
    FakeAudio.failPlay = false;
    vi.stubGlobal("Audio", FakeAudio);
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("waits for earlier chunks and plays in sequence order", () => {
    const { result } = renderHook(() => useAudioQueue(vi.fn()));
    act(() => result.current.enqueue(chunk(1)));
    expect(FakeAudio.instances).toHaveLength(0);
    act(() => result.current.enqueue(chunk(0)));
    expect(FakeAudio.instances).toHaveLength(1);
    act(() => FakeAudio.instances[0].onended?.());
    expect(FakeAudio.instances).toHaveLength(2);
    act(() => FakeAudio.instances[1].onended?.());
    expect(result.current.isPlaying).toBe(false);
  });

  it("stop clears pending chunks and resets", () => {
    const { result } = renderHook(() => useAudioQueue(vi.fn()));
    act(() => result.current.enqueue(chunk(0)));
    act(() => result.current.enqueue(chunk(2)));
    act(() => result.current.stop());
    expect(result.current.isPlaying).toBe(false);
    act(() => result.current.enqueue(chunk(0)));
    expect(FakeAudio.instances).toHaveLength(2);
  });

  it("reports a failed chunk and moves on", async () => {
    FakeAudio.failPlay = true;
    const onError = vi.fn();
    const { result } = renderHook(() => useAudioQueue(onError));
    await act(async () => {
      result.current.enqueue(chunk(0));
      result.current.enqueue(chunk(1));
    });
    expect(onError).toHaveBeenCalled();
    expect(FakeAudio.instances.length).toBe(2);
  });
});
