import { ImageResponse } from 'next/og';

export const alt = 'THE ASTHETICS — Coastal Dining Architecture';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          background: 'linear-gradient(135deg, #101512 0%, #1B2C23 65%, #101512 100%)',
          color: '#F2EFE7',
          fontFamily: 'Georgia, serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '16px',
            fontSize: '18px',
            letterSpacing: '0.28em',
            color: '#B8A68A',
          }}
        >
          <span>THE ASTHETICS · COASTAL PAVILION</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <div style={{ fontSize: '76px', lineHeight: 1.04, fontWeight: 400 }}>
            The coast, framed.
          </div>
          <div style={{ fontSize: '26px', color: '#C6CEC8', maxWidth: '820px', lineHeight: 1.4 }}>
            Interactive coastal dining architecture with live table availability across 36 tables and 144 sightlines.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            gap: '24px',
            fontSize: '18px',
            color: '#B8A68A',
            letterSpacing: '0.12em',
          }}
        >
          <span>WINDOW SEATING</span>
          <span>·</span>
          <span>DINING HALL</span>
          <span>·</span>
          <span>OCEAN TERRACE</span>
          <span>·</span>
          <span>SUNSET DECK</span>
        </div>
      </div>
    ),
    { ...size },
  );
}
