import { vi } from "vitest";

// Giả lập cấu hình Supabase để các test cloud không bị bỏ qua bởi guard thiếu cấu hình.
vi.stubEnv("VITE_SUPABASE_URL", "https://test.supabase.co");
vi.stubEnv("VITE_SUPABASE_ANON_KEY", "test-anon-key");

class LocalStorageMock {
	private store = new Map<string, string>();

	clear() {
		this.store.clear();
	}

	getItem(key: string) {
		return this.store.has(key) ? this.store.get(key)! : null;
	}

	key(index: number) {
		return Array.from(this.store.keys())[index] ?? null;
	}

	removeItem(key: string) {
		this.store.delete(key);
	}

	setItem(key: string, value: string) {
		this.store.set(key, String(value));
	}

	get length() {
		return this.store.size;
	}
}

class CustomEventMock<T = unknown> extends Event {
	detail: T;

	constructor(type: string, params?: CustomEventInit<T>) {
		super(type, params);
		this.detail = params?.detail as T;
	}
}

const hasDomWindow = typeof globalThis.window !== "undefined" && typeof globalThis.document !== "undefined";

if (!globalThis.localStorage) {
	Object.defineProperty(globalThis, "localStorage", {
		value: new LocalStorageMock(),
		configurable: true
	});
}

if (!globalThis.CustomEvent) {
	Object.defineProperty(globalThis, "CustomEvent", {
		value: CustomEventMock,
		configurable: true
	});
}

if (!hasDomWindow) {
	const windowTarget = new EventTarget();

	Object.defineProperty(globalThis, "window", {
		value: {
			dispatchEvent: (event: Event) => windowTarget.dispatchEvent(event),
			addEventListener: (type: string, listener: EventListenerOrEventListenerObject) =>
				windowTarget.addEventListener(type, listener as EventListener),
			removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) =>
				windowTarget.removeEventListener(type, listener as EventListener)
		},
		configurable: true
	});
}
