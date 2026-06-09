import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import offlineMapManager from '../../utils/OfflineMapManager';

const AutoCacheTileLayer = ({ url, attribution, mapType, maxZoom }) => {
  const map = useMap();
  const layerRef = useRef(null);

  useEffect(() => {
    // Pastikan manager di-inisiasi
    offlineMapManager.init().catch(console.error);

    const CachingLayer = L.TileLayer.extend({
      createTile: function (coords, done) {
        let tile = document.createElement('img');
        
        L.DomEvent.on(tile, 'load', L.bind(this._tileOnLoad, this, done, tile));
        L.DomEvent.on(tile, 'error', L.bind(this._tileOnError, this, done, tile));

        if (this.options.crossOrigin || this.options.crossOrigin === '') {
          tile.crossOrigin = this.options.crossOrigin === true ? '' : this.options.crossOrigin;
        }

        tile.alt = '';
        tile.setAttribute('role', 'presentation');

        const { x, y, z } = coords;
        // Gunakan mapType persis agar OfflineMapManager paham (satellite atau standard/streets)
        const currentType = this.options.mapType === 'satellite' ? 'satellite' : 'streets';

        // 1. Cek Caching dulu menggunakan getTile
        // OfflineMapManager default ke 'streets' kalo gak diset
        offlineMapManager.getTile(x, y, z, currentType)
          .then(cachedUrl => {
            if (cachedUrl) {
              // Set background jadi tile yang dikembalikan db
              tile.src = cachedUrl;
            } else {
              // 2. Fetch origin dari online
              const tileUrl = offlineMapManager.getTileUrl(x, y, z, currentType);
              tile.src = tileUrl;
              
              // 3. Simpan buat nanti tanpa mem-bloking render
              if (navigator.onLine) {
                 offlineMapManager.downloadTile(x, y, z, currentType).catch(console.warn);
              }
            }
          })
          .catch(err => {
             // Fallback kalo IndexedDB error
             tile.src = offlineMapManager.getTileUrl(x, y, z, currentType);
          });

        return tile;
      }
    });

    if (layerRef.current) {
       layerRef.current.remove();
    }

    layerRef.current = new CachingLayer(url, {
      attribution,
      maxZoom,
      mapType,
      crossOrigin: true
    });

    layerRef.current.addTo(map);

    return () => {
      if (layerRef.current) {
        layerRef.current.remove();
      }
    };
  }, [map, url, mapType, maxZoom, attribution]);

  return null;
};

export default AutoCacheTileLayer;
