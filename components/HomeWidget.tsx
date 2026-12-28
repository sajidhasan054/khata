import { useEffect, useState } from 'react';

interface Phone { widget?(): boolean }
const phone = () => (window as { KhataPhone?: Phone }).KhataPhone;

/** Shown inside the Android app only, from the version that has a widget. */
export function HomeWidget() {
  const [there, setThere] = useState(false);
  const [byHand, setByHand] = useState(false);
  useEffect(() => setThere(typeof phone()?.widget === 'function'), []);
  if (!there) return null;
  return (
    <section>
      <h2>Home screen widget</h2>
      <p>See what your household spent today and this month without opening Khata. Anyone who sees your home screen can read it.</p>
      <button className="btn main" onClick={() => setByHand(!phone()!.widget!())}>Add the widget</button>
      {byHand && <p role="status">Your phone wants you to add it by hand: hold an empty spot on the home screen, tap <b>Widgets</b>, and choose <b>Khata</b>.</p>}
    </section>
  );
}
