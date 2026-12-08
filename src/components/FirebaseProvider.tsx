import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { HAS_FIRESTORE, auth, db, googleProvider } from '../firebase';

const BOOTSTRAPPED_ADMIN_EMAIL = 'qin.qanita@gmail.com';

// Strictly in-memory OAuth access token cache (never persisted to localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
let isSigningIn = false;

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  authBusy: boolean;
  authError: string;
  isFirebaseAdmin: boolean;
  driveAccessToken: string | null;
  hasDriveAccess: boolean;
  signInWithGoogle: () => Promise<{ user: User; accessToken: string | null } | null>;
  signOutFirebase: () => Promise<void>;
  clearDriveToken: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

async function checkIsAdminUser(nextUser: User | null): Promise<boolean> {
  if (!nextUser || !nextUser.emailVerified) return false;
  if (nextUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
    return true;
  }
  if (!HAS_FIRESTORE) return false;
  try {
    const snap = await getDoc(doc(db, 'admins', nextUser.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [isFirebaseAdmin, setIsFirebaseAdmin] = useState(false);
  const [driveAccessToken, setDriveAccessToken] = useState<string | null>(
    cachedDriveAccessToken
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        cachedDriveAccessToken = null;
        setDriveAccessToken(null);
        setIsFirebaseAdmin(false);
        setAuthReady(true);
        return;
      }
      void checkIsAdminUser(nextUser).then((isAdmin) => {
        setIsFirebaseAdmin(isAdmin);
        if (!isAdmin) {
          cachedDriveAccessToken = null;
          setDriveAccessToken(null);
        } else if (!isSigningIn && cachedDriveAccessToken) {
          setDriveAccessToken(cachedDriveAccessToken);
        }
        setAuthReady(true);
      });
    });
    return () => unsub();
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthBusy(true);
    setAuthError('');
    isSigningIn = true;
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const isAdmin = await checkIsAdminUser(result.user);
      if (!isAdmin) {
        cachedDriveAccessToken = null;
        setDriveAccessToken(null);
        setIsFirebaseAdmin(false);
        await signOut(auth).catch(() => {});
        setUser(null);
        setAuthError(
          `Akses ditolak. Hanya akun admin terverifikasi (${BOOTSTRAPPED_ADMIN_EMAIL}) yang diizinkan.`
        );
        return null;
      }
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const token = credential?.accessToken ?? null;
      cachedDriveAccessToken = token;
      setDriveAccessToken(token);
      setUser(result.user);
      setIsFirebaseAdmin(true);
      if (!token) {
        setAuthError(
          'Izin akses Google Drive belum diperoleh. Silakan coba masuk kembali dan centang izin Google Drive.'
        );
      }
      return { user: result.user, accessToken: token };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal masuk dengan akun Google.';
      setAuthError(msg);
      return null;
    } finally {
      isSigningIn = false;
      setAuthBusy(false);
    }
  }, []);

  const signOutFirebase = useCallback(async () => {
    setAuthBusy(true);
    setAuthError('');
    try {
      await signOut(auth);
      cachedDriveAccessToken = null;
      setDriveAccessToken(null);
      setUser(null);
      setIsFirebaseAdmin(false);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const clearDriveToken = useCallback(() => {
    cachedDriveAccessToken = null;
    setDriveAccessToken(null);
  }, []);

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        authBusy,
        authError,
        isFirebaseAdmin,
        driveAccessToken: isFirebaseAdmin ? driveAccessToken : null,
        hasDriveAccess: Boolean(user && isFirebaseAdmin && driveAccessToken),
        signInWithGoogle,
        signOutFirebase,
        clearDriveToken,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase harus digunakan di dalam FirebaseProvider.');
  }
  return ctx;
}
