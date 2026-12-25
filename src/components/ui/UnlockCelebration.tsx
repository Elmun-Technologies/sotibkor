"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";

/**
 * Dars yoki daraja o'tilganda bir marta ko'rinadigan bayram kartasi
 * (brendbuk motion: tez kirish, yashil "Dialog" belgisi, sochiluvchi nuqtalar).
 * Har kalit uchun faqat bir marta (localStorage), "Reduce motion"da animatsiyasiz.
 */
export function UnlockCelebration({
  storageKey,
  title,
  subtitle,
}: {
  storageKey: string;
  title: string;
  subtitle?: string;
}) {
  const reduce = useReducedMotion();
  const [show, setShow] = useState(false);

  useEffect(() => {
    try {
      const key = `sotibkor_celebrated_${storageKey}`;
      if (!localStorage.getItem(key)) {
        localStorage.setItem(key, "1");
        setShow(true);
      }
    } catch {
      /* localStorage yo'q — ko'rsatmaymiz */
    }
  }, [storageKey]);

  if (!show) return null;

  const dots = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2;
    return { x: Math.cos(a) * 70, y: Math.sin(a) * 70, d: i * 0.02 };
  });

  return (
    <motion.div
      role="status"
      aria-live="polite"
      className="ink relative mb-6 flex items-center gap-5 overflow-hidden rounded-[var(--r-card)] p-6"
      initial={reduce ? false : { opacity: 0, y: 16, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.42, ease: [0.2, 0.7, 0.2, 1] }}
    >
      <div className="relative grid h-16 w-16 shrink-0 place-items-center">
        {!reduce &&
          dots.map((p, i) => (
            <motion.span
              key={i}
              className="absolute h-1.5 w-1.5 rounded-full bg-[#2EE27F]"
              initial={{ x: 0, y: 0, opacity: 1 }}
              animate={{ x: p.x, y: p.y, opacity: 0 }}
              transition={{ duration: 0.9, delay: 0.25 + p.d, ease: "easeOut" }}
            />
          ))}
        <motion.svg
          width="64"
          height="64"
          viewBox="0 0 96 96"
          aria-hidden
          initial={reduce ? false : { scale: 0.6, rotate: -8 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 380, damping: 18, delay: 0.1 }}
        >
          <path d="M29 12H49A17 17 0 0 1 66 29V29A17 17 0 0 1 49 46H15A3 3 0 0 1 12 43V29A17 17 0 0 1 29 12Z" fill="var(--on-ink)" />
          <path d="M47 50H81A3 3 0 0 1 84 53V67A17 17 0 0 1 67 84H47A17 17 0 0 1 30 67V67A17 17 0 0 1 47 50Z" fill="#2EE27F" />
          <path d="M48 67l6 6 12-12" stroke="#0B0B0D" strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </motion.svg>
      </div>
      <div>
        <p className="display text-2xl">{title}</p>
        {subtitle && <p className="mt-1 text-sm text-[color:var(--on-ink-muted)]">{subtitle}</p>}
      </div>
    </motion.div>
  );
}
