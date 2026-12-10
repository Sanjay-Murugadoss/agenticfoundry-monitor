import React from 'react';

export function SkeletonLoader({ rows = 3, height = 18 }: { rows?: number; height?: number }) {
  return (
    <div className="space-y-2.5" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="animate-pulse rounded-lg"
          style={{
            height: `${height}px`,
            width: i === rows - 1 ? '72%' : '100%',
            backgroundColor: 'var(--card2)',
            border: '1px solid var(--bd)',
          }}
        />
      ))}
    </div>
  );
}
