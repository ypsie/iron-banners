// Weapon silhouettes as inline SVG (side view, muzzle to the right).
const svg = (body) => `<svg class="gun" viewBox="0 0 64 32" aria-hidden="true"><g fill="currentColor">${body}</g></svg>`;

export const WEAPON_SVG = {
  pistol: svg('<rect x="14" y="9" width="30" height="7" rx="1.5"/><rect x="44" y="10" width="6" height="4"/><path d="M16 16h12l-2 13h-8z"/><path d="M28 16h4l-2 5h-3z" opacity=".7"/>'),
  smg: svg('<rect x="10" y="10" width="36" height="7" rx="1.5"/><rect x="46" y="11.5" width="9" height="3"/><path d="M22 17h7l-1.5 12h-6z"/><path d="M33 17h5l1 10h-5z"/><path d="M2 11h8v4H5l-3 4z"/>'),
  shotgun: svg('<rect x="18" y="9" width="42" height="4.5" rx="1"/><rect x="24" y="14" width="26" height="4" rx="1"/><path d="M2 12l16-3v9L4 22z"/><path d="M20 18h5l-1 7h-4z"/>'),
  rifle: svg('<rect x="14" y="10" width="32" height="7" rx="1"/><rect x="46" y="11.5" width="14" height="3"/><path d="M2 10h12v7H6l-4 5z"/><path d="M26 17h6l2 11h-6z"/><path d="M20 17h5l-1 7h-4z"/><rect x="22" y="6" width="14" height="3" rx="1"/>'),
  minigun: svg('<rect x="22" y="7" width="38" height="3"/><rect x="22" y="11" width="38" height="3"/><rect x="22" y="15" width="38" height="3"/><rect x="10" y="5" width="16" height="15" rx="3"/><path d="M12 20h8l-2 9h-6z"/><rect x="56" y="5" width="4" height="15" rx="1"/>'),
  rail: svg('<rect x="10" y="10" width="40" height="8" rx="2"/><rect x="50" y="12" width="12" height="4" rx="1"/><rect x="18" y="7" width="26" height="3" rx="1" opacity=".75"/><rect x="18" y="18" width="26" height="3" rx="1" opacity=".75"/><path d="M2 12h8v6H4z"/><path d="M24 21h6l-1 8h-5z"/>'),
};
