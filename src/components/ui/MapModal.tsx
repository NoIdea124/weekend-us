'use client';

import { useEffect, useRef, useState } from 'react';

interface MapModalProps {
  name: string;
  address?: string;
  lng?: number;
  lat?: number;
  distance_km?: number;
  rating?: number;
  city?: string;
  onClose: () => void;
}

const AMAP_KEY = '13c8bd7a8832f670e5b08e65c6c6db3a';

// ============ GCJ-02 → WGS-84 coordinate conversion ============
// Amap uses GCJ-02 (China's offset system), OSM tiles need WGS-84.
// Using iterative approach for sub-meter accuracy.

const PI = Math.PI;
const A = 6378245.0; // semi-major axis
const EE = 0.00669342162296594323; // eccentricity squared

function transformLat(x: number, y: number): number {
  let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += (20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0 / 3.0;
  ret += (20.0 * Math.sin(y * PI) + 40.0 * Math.sin(y / 3.0 * PI)) * 2.0 / 3.0;
  ret += (160.0 * Math.sin(y / 12.0 * PI) + 320.0 * Math.sin(y * PI / 30.0)) * 2.0 / 3.0;
  return ret;
}

function transformLng(x: number, y: number): number {
  let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += (20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0 / 3.0;
  ret += (20.0 * Math.sin(x * PI) + 40.0 * Math.sin(x / 3.0 * PI)) * 2.0 / 3.0;
  ret += (150.0 * Math.sin(x / 12.0 * PI) + 300.0 * Math.sin(x / 30.0 * PI)) * 2.0 / 3.0;
  return ret;
}

function gcj02ToWgs84(gcjLng: number, gcjLat: number): [number, number] {
  let dLat = transformLat(gcjLng - 105.0, gcjLat - 35.0);
  let dLng = transformLng(gcjLng - 105.0, gcjLat - 35.0);
  const radLat = gcjLat / 180.0 * PI;
  let magic = Math.sin(radLat);
  magic = 1 - EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / ((A * (1 - EE)) / (magic * sqrtMagic) * PI);
  dLng = (dLng * 180.0) / (A / sqrtMagic * Math.cos(radLat) * PI);

  // Iterative refinement for better accuracy
  const wgsLat = gcjLat - dLat;
  const wgsLng = gcjLng - dLng;

  // Second pass: use the WGS result to compute the GCJ offset and adjust
  let dLat2 = transformLat(wgsLng - 105.0, wgsLat - 35.0);
  let dLng2 = transformLng(wgsLng - 105.0, wgsLat - 35.0);
  const radLat2 = wgsLat / 180.0 * PI;
  let magic2 = Math.sin(radLat2);
  magic2 = 1 - EE * magic2 * magic2;
  const sqrtMagic2 = Math.sqrt(magic2);
  dLat2 = (dLat2 * 180.0) / ((A * (1 - EE)) / (magic2 * sqrtMagic2) * PI);
  dLng2 = (dLng2 * 180.0) / (A / sqrtMagic2 * Math.cos(radLat2) * PI);

  return [gcjLng - dLng2, gcjLat - dLat2];
}

// ============ Geocoding with city context ============

async function geocodeWithCity(query: string, city?: string): Promise<{ lng: number; lat: number } | null> {
  try {
    // Use Amap POI search first — more accurate for place names like "银泰城"
    const poiUrl = `https://restapi.amap.com/v3/place/text?key=${AMAP_KEY}&keywords=${encodeURIComponent(query)}&city=${encodeURIComponent(city || '')}&citylimit=true&offset=1&page=1`;
    const poiRes = await fetch(poiUrl);
    const poiData = await poiRes.json();
    if (poiData.status === '1' && poiData.pois?.length) {
      const [lng, lat] = poiData.pois[0].location.split(',').map(Number);
      return { lng, lat };
    }

    // Fallback: geocode API with city hint
    let geoUrl = `https://restapi.amap.com/v3/geocode/geo?key=${AMAP_KEY}&address=${encodeURIComponent(query)}`;
    if (city) {
      geoUrl += `&city=${encodeURIComponent(city)}`;
    }
    const res = await fetch(geoUrl);
    const data = await res.json();
    if (data.status === '1' && data.geocodes?.length) {
      const [lng, lat] = data.geocodes[0].location.split(',').map(Number);
      return { lng, lat };
    }
  } catch {
    // ignore
  }
  return null;
}

export default function MapModal({ name, address, lng, lat, distance_km, rating, city, onClose }: MapModalProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [resolvedLng, setResolvedLng] = useState(lng);
  const [resolvedLat, setResolvedLat] = useState(lat);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      let finalLng = lng;
      let finalLat = lat;

      // Validate coordinates are within China bounds (rough check)
      // If coordinates are clearly wrong, treat as missing
      const isValidChinaCoord = (lo: number, la: number) =>
        lo >= 73 && lo <= 136 && la >= 3 && la <= 54;

      const needsGeocode = !finalLng || !finalLat || !isValidChinaCoord(finalLng, finalLat);

      if (needsGeocode) {
        // Always re-geocode with city context for accuracy
        const query = address || name;
        const result = await geocodeWithCity(query, city);
        if (result) {
          finalLng = result.lng;
          finalLat = result.lat;
        }
        // If address failed, try name directly
        if ((!finalLng || !finalLat) && address) {
          const nameResult = await geocodeWithCity(name, city);
          if (nameResult) {
            finalLng = nameResult.lng;
            finalLat = nameResult.lat;
          }
        }
      }

      if (cancelled) return;

      if (!finalLng || !finalLat) {
        setError('无法定位该地点');
        setLoading(false);
        return;
      }

      setResolvedLng(finalLng);
      setResolvedLat(finalLat);

      // Convert GCJ-02 → WGS-84 for OSM tiles
      const [wgsLng, wgsLat] = gcj02ToWgs84(finalLng, finalLat);

      // Dynamically import Leaflet (client-side only)
      const L = (await import('leaflet')).default;

      if (cancelled || !mapRef.current) return;

      // Clean up previous map instance
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }

      const map = L.map(mapRef.current, {
        center: [wgsLat, wgsLng],
        zoom: 15,
        zoomControl: false,
        attributionControl: false,
      });

      mapInstanceRef.current = map;

      // CartoDB Voyager tiles — better availability in China than OSM
      L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
        maxZoom: 19,
        subdomains: 'abcd',
      }).addTo(map);

      // Custom marker icon (red pin)
      const icon = L.divIcon({
        className: '',
        html: `<div style="
          width: 28px; height: 28px;
          background: #FF8A6B;
          border: 3px solid white;
          border-radius: 50% 50% 50% 0;
          transform: rotate(-45deg);
          box-shadow: 0 2px 6px rgba(0,0,0,0.3);
        "></div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 28],
      });

      L.marker([wgsLat, wgsLng], { icon })
        .addTo(map)
        .bindPopup(`<b>${name}</b>`, { closeButton: false })
        .openPopup();

      // Fix tile rendering after container becomes visible
      setTimeout(() => map.invalidateSize(), 100);

      setLoading(false);
    }

    init();

    return () => {
      cancelled = true;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [lng, lat, address, name, city]);

  const amapUrl = resolvedLng && resolvedLat
    ? `https://uri.amap.com/marker?position=${resolvedLng},${resolvedLat}&name=${encodeURIComponent(name)}`
    : `https://uri.amap.com/search?keyword=${encodeURIComponent(name)}`;

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-black/50" onClick={onClose}>
      <div
        className="mt-auto bg-[#FFFDFB] rounded-t-2xl max-h-[85vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[rgba(255,138,107,0.06)]">
          <h3 className="text-base font-semibold text-[#2D2A26] truncate flex-1 mr-2">{name}</h3>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full bg-[#F5F0ED] text-[#6B6560] shrink-0"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Map */}
        <div className="relative w-full h-[280px] bg-[#F5F0ED]">
          <div ref={mapRef} className="w-full h-full" />
          {loading && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#FFF8F5]">
              <div className="flex flex-col items-center gap-2">
                <div className="w-8 h-8 border-3 border-[#FFD4C7] border-t-[#FF8A6B] rounded-full animate-spin" />
                <span className="text-xs text-[#A8A29E]">加载地图中...</span>
              </div>
            </div>
          )}
          {error && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#FFF8F5]">
              <p className="text-sm text-[#A8A29E]">{error}</p>
            </div>
          )}
        </div>

        {/* Info */}
        <div className="px-4 py-3 space-y-2">
          {address && (
            <div className="flex items-start gap-2">
              <span className="text-[#A8A29E] shrink-0">📍</span>
              <p className="text-sm text-[#6B6560]">{address}</p>
            </div>
          )}
          <div className="flex items-center gap-4 text-sm text-[#A8A29E]">
            {distance_km !== undefined && <span>距离 {distance_km}km</span>}
            {rating !== undefined && rating > 0 && <span>评分 {rating}</span>}
          </div>
        </div>

        {/* Action */}
        <div className="px-4 pb-6 pt-1">
          <a
            href={amapUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="block w-full h-11 bg-gradient-to-r from-[#FF8A6B] to-[#FF6B8A] text-white rounded-xl text-sm font-medium flex items-center justify-center gap-2 active:opacity-90"
          >
            <span>📍</span> 在高德地图中打开
          </a>
        </div>
      </div>
    </div>
  );
}
