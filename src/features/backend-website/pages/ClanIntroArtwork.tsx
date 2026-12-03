import './clan-intro-artwork.css';

/** Decorative artwork follows the selected theme; it never depicts a clan's actual records. */
export function ClanIntroArtwork() {
  return (
    <div className="clan-intro-artwork" role="img" aria-label="Minh họa cây cội nguồn">
      <span className="clan-intro-artwork-tree" aria-hidden="true" />
    </div>
  );
}
