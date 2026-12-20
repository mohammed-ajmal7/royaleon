import { useId } from "react";

export type CardFormKind = "evolution" | "hero";

type Props = {
  form: CardFormKind;
  className?: string;
  decorative?: boolean;
};

const FORM_ASSETS: Record<CardFormKind, string> = {
  evolution: "https://api-assets.clashroyale.com/cardevolutions/300/jAj1Q5rclXxU9kVImGqSJxa4wEMfEhvwNQ_4jiGUuqg.png",
  hero: "https://api-assets.clashroyale.com/cardheroes/300/jAj1Q5rclXxU9kVImGqSJxa4wEMfEhvwNQ_4jiGUuqg.png",
};

/**
 * The badge is cropped from the official Clash Royale card-form art.
 * Both official form assets carry the same form marker across cards.
 */
export function CardFormIcon({ form, className, decorative = false }: Props) {
  const rawId = useId();
  const clipId = "card-form-" + rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const evolution = form === "evolution";
  const path = evolution
    ? "M45 1 C49 1 52 4 55 7 L85 37 C91 43 91 47 85 53 L55 83 C52 86 49 89 45 89 C41 89 38 86 35 83 L5 53 C-1 47 -1 43 5 37 L35 7 C38 4 41 1 45 1 Z"
    : "M45 1 C49 1 52 4 55 7 L85 37 C91 43 91 47 85 53 L55 83 C52 86 49 89 45 89 C41 89 38 86 35 83 L5 53 C-1 47 -1 43 5 37 L35 7 C38 4 41 1 45 1 Z";
  // The evolution marker occupies a slightly larger badge area than the hero marker.
  const image = evolution
    ? { x: -105, y: -35, width: 300, height: 420 }
    : { x: -148, y: -51, width: 386, height: 540 };
  return (
    <svg
      className={className}
      viewBox="0 0 90 90"
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : evolution ? "Evolution" : "Hero"}
      aria-hidden={decorative ? true : undefined}
      focusable="false"
    >
      <defs>
        <clipPath id={clipId}>
          <path d={path}/>
        </clipPath>
      </defs>
      <path d={path} fill={evolution ? "#8d46d1" : "#e9a92e"}/>
      <image
        href={FORM_ASSETS[form]}
        x={image.x}
        y={image.y}
        width={image.width}
        height={image.height}
        preserveAspectRatio="none"
        clipPath={`url(#${clipId})`}
      />
    </svg>
  );
}

export function SpecialFormEmptyArt({ isHero }: { isHero: boolean }) {
  return isHero ? (
    <svg viewBox="0 0 180 150" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="90" cy="72" r="59" fill="#EEF3FC"/><circle cx="90" cy="72" r="48" fill="#F8FAFF"/>
      <path d="M31 45l5 8 8 2-8 4-5 8-3-8-8-4 8-2 3-8Z" fill="#E4B64D"/>
      <path d="M145 35l3 6 7 2-7 3-3 7-3-7-7-3 7-2 3-6Z" fill="#E4B64D"/>
      <path d="M147 103l3 5 6 2-6 3-3 6-3-6-6-3 6-2 3-5Z" fill="#A9BCE5"/>
      <path d="M54 42 90 27l36 15v35c0 25-15 39-36 50-21-11-36-25-36-50V42Z" fill="#fff" stroke="#3157A5" strokeWidth="3" strokeLinejoin="round"/>
      <path d="M63 49 90 38l27 11v27c0 18-10 29-27 39-17-10-27-21-27-39V49Z" fill="#E8EFFB"/>
      <path d="M71 69c0-11 8-19 19-19s19 8 19 19v5H71v-5Z" fill="#3157A5"/>
      <path d="M68 73h44l-5 14H73l-5-14Z" fill="#E4B64D" stroke="#24447F" strokeWidth="2" strokeLinejoin="round"/>
      <path d="M80 72v-7m20 7v-7" stroke="#fff" strokeWidth="3" strokeLinecap="round"/>
      <path d="M90 88v12" stroke="#3157A5" strokeWidth="3" strokeLinecap="round"/>
      <path d="m84 91 6 5 6-5" stroke="#3157A5" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M44 116c10-7 18-8 27-4m65 4c-10-7-18-8-27-4" stroke="#9CB1DD" strokeWidth="3" strokeLinecap="round"/>
    </svg>
  ) : (
    <svg viewBox="0 0 180 150" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="90" cy="72" r="59" fill="#F2EDFC"/><circle cx="90" cy="72" r="47" fill="#FBF9FF"/>
      <path d="M36 41l4 8 8 3-8 3-4 8-4-8-8-3 8-3 4-8Z" fill="#B59AEF"/>
      <path d="M145 35l3 7 7 3-7 3-3 7-3-7-7-3 7-3 3-7Z" fill="#D8C8FA"/>
      <path d="M145 104l3 5 6 2-6 3-3 6-3-6-6-3 6-2 3-5Z" fill="#A993E5"/>
      <path d="M91 27 119 54 106 112 72 124 48 82 61 43 91 27Z" fill="#E7DDFC" stroke="#8060C8" strokeWidth="3" strokeLinejoin="round"/>
      <path d="m91 27 4 44-23 53-24-42 13-39 30-16Z" fill="#C7B2F4"/>
      <path d="m91 27 28 27-24 17-4-44Z" fill="#F5F0FF"/>
      <path d="m95 71 24-17-13 58-34 12 23-53Z" fill="#A98CE8"/>
      <path d="m96 52-19 24h14l-7 25 22-31H92l4-18Z" fill="#fff" stroke="#7553BD" strokeWidth="2" strokeLinejoin="round"/>
      <path d="M53 104c10 7 22 11 37 11 13 0 24-3 34-10" stroke="#B8A5E9" strokeWidth="3" strokeLinecap="round"/>
    </svg>
  );
}
