// Shared by fixed desktop/mobile windows and the virtualized album library.
export default function OverlapMask({ id, width = 1, height = 1, intersections = [], units = 'objectBoundingBox' }) {
  return <mask id={id} maskContentUnits={units} style={{ maskType: 'luminance' }}>
    <rect x="0" y="0" width={width} height={height} fill="white" />
    {intersections.map((rect, index) => <rect key={index}
      x={rect.x} y={rect.y} width={rect.w} height={rect.h} fill="#7f7f7f"
    />)}
  </mask>;
}
