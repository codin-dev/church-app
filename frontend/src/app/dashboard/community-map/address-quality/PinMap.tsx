'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { exactPoint, type AddressRow, type Point } from './quality';

interface Props {
  row: AddressRow;
  point: Point | null;
  onChange: (value: Point) => void;
}

export default function PinMap({ row, point, onChange }: Props) {
  const initial = exactPoint(row);
  const known = row.latitude !== null && row.longitude !== null;
  const center = known ? { latitude: row.latitude!, longitude: row.longitude! } : undefined;
  return <PinPickerMap center={center} zoom={initial ? 18 : row.category === 'street' ? 15 : known ? 12 : 6}
    approximateRadius={known && !initial ? (row.category === 'street' ? 200 : 1500) : undefined}
    point={point} onChange={onChange}/>;
}

export function PinPickerMap({ center, zoom, approximateRadius, point, onChange, label, markerLabel }: {
  center?: Point;
  zoom: number;
  approximateRadius?: number;
  point: Point | null;
  onChange?: (value: Point) => void;
  label?: string;
  markerLabel?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.Marker | null>(null);
  const [tileError, setTileError] = useState(false);
  const [zoomIn, setZoomIn] = useState(false);

  const { latitude = 45.9, longitude = 24.9 } = center ?? {};
  useEffect(() => {
    const instance = L.map(host.current!, {
      center: [latitude, longitude], zoom,
      zoomControl: false, maxZoom: 19, minZoom: 3,
    });
    map.current = instance;
    L.control.zoom({ zoomInTitle: 'Apropie', zoomOutTitle: 'Depărtează' }).addTo(instance);
    instance.attributionControl.setPrefix(false);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, noWrap: true, referrerPolicy: 'strict-origin-when-cross-origin',
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    }).on('tileerror', () => setTileError(true)).on('tileload', () => setTileError(false)).addTo(instance);
    if (approximateRadius) {
      L.circle([latitude, longitude], {
        radius: approximateRadius, color: '#b45309',
        weight: 2, dashArray: '6 6', fillOpacity: 0.07, interactive: false,
      }).addTo(instance);
    }
    if (onChange) instance.on('click', event => {
      if (instance.getZoom() < 16) {
        setZoomIn(true);
        instance.setView(event.latlng, Math.min(16, instance.getZoom() + 3));
        return;
      }
      setZoomIn(false);
      onChange({ latitude: event.latlng.lat, longitude: event.latlng.wrap().lng });
    });
    instance.on('zoomend', () => { if (instance.getZoom() >= 16) setZoomIn(false); });
    const observer = new ResizeObserver(() => instance.invalidateSize());
    observer.observe(host.current!);
    return () => { observer.disconnect(); instance.remove(); map.current = null; marker.current = null; };
  }, [latitude, longitude, zoom, approximateRadius, onChange]);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    if (!point) { marker.current?.remove(); marker.current = null; return; }
    const position = L.latLng(point.latitude, point.longitude);
    if (!marker.current) {
      const icon = L.divIcon({
        className: 'address-pin', iconSize: [36, 44], iconAnchor: [18, 43],
        html: '<svg width="36" height="44" viewBox="0 0 36 44" aria-hidden="true"><path d="M18 42C15 39 2 24 2 18a16 16 0 1 1 32 0c0 6-13 21-16 24Z" fill="#be123c" stroke="white" stroke-width="2"/><circle cx="18" cy="18" r="6" fill="white"/></svg>',
      });
      const pin = L.marker(position, { icon, draggable: !!onChange, title: markerLabel ?? 'Poziția aleasă' }).addTo(instance);
      if (onChange) pin.on('dragend', () => {
        const { lat, lng } = pin.getLatLng().wrap();
        onChange({ latitude: lat, longitude: lng });
      });
      marker.current = pin;
    } else marker.current.setLatLng(position);
    if (!instance.getBounds().contains(position) || instance.getZoom() < 16) instance.setView(position, 18);
  }, [point, onChange, markerLabel]);

  return <>
    <div ref={host} role="region" aria-label={label ?? 'Hartă pentru alegerea poziției'}
      className="isolate h-[clamp(240px,42dvh,450px)] w-full rounded-xl border border-line"/>
    {zoomIn && <p role="status" className="mt-2 text-sm">Apropie harta până vezi clădirile, apoi alege poziția.</p>}
    {tileError && <p role="alert" className="mt-2 text-sm text-red-700">Harta nu s-a încărcat complet.{onChange && ' Poți introduce coordonatele mai jos.'}</p>}
  </>;
}
