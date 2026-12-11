import { getApp, getApps, initializeApp } from "firebase/app";
import { doc, getDocFromServer, getFirestore } from "firebase/firestore";

export const firebaseConfig = {
  apiKey: "AIzaSyAAEvSby7Q2iTEX1NNufDWTeRMMO74XXxM",
  authDomain: "meri-awaaz-3f62f.firebaseapp.com",
  projectId: "meri-awaaz-3f62f",
  storageBucket: "meri-awaaz-3f62f.firebasestorage.app",
  messagingSenderId: "353407716035",
  appId: "1:353407716035:web:7ab5e1c7b8fa8d8788f076",
  measurementId: "G-CVFJGBY7RP",
};

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app);

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  projectId: string;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    projectId: firebaseConfig.projectId,
  };
  console.error("Firestore Error:", JSON.stringify(errInfo));
  throw error instanceof Error ? error : new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
    return true;
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes("the client is offline")
    ) {
      console.error(
        "Firestore client is offline. Please check your Firebase configuration and network."
      );
      return false;
    }
    // Permission errors or missing test doc still indicate live connectivity to Firestore
    return true;
  }
}

void testFirestoreConnection();

/**
 * Recursively strips `undefined` values so Firestore `setDoc` / `updateDoc`
 * never throws on optional TypeScript properties.
 */
export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val !== undefined) {
        out[key] = stripUndefined(val);
      }
    }
    return out as T;
  }
  return value;
}
