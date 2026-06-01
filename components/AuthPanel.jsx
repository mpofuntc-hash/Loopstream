"use client";

import { useEffect, useState } from "react";
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { getFirebaseAuth, getFirebaseStore } from "@/lib/firebase";

export default function AuthPanel() {
  const [user, setUser] = useState(null);
  const [notifications, setNotifications] = useState(false);
  const auth = getFirebaseAuth();
  const store = getFirebaseStore();

  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, async currentUser => {
      setUser(currentUser);
      if (currentUser && store) {
        const snap = await getDoc(doc(store, "users", currentUser.uid));
        setNotifications(Boolean(snap.data()?.notifications));
      }
    });
  }, [auth, store]);

  async function toggleNotifications() {
    if (!user || !store) return;
    const nextValue = !notifications;
    setNotifications(nextValue);
    await setDoc(doc(store, "users", user.uid), { notifications: nextValue }, { merge: true });
  }

  if (!auth) return null;

  return (
    <section className="auth-panel">
      {user ? (
        <>
          <span>{user.displayName || user.email}</span>
          <label>
            <input type="checkbox" checked={notifications} onChange={toggleNotifications} />
            Site update notifications
          </label>
          <button type="button" onClick={() => signOut(auth)}>Sign out</button>
        </>
      ) : (
        <button type="button" onClick={() => signInWithPopup(auth, new GoogleAuthProvider())}>
          Sign in for watchlist
        </button>
      )}
    </section>
  );
}
