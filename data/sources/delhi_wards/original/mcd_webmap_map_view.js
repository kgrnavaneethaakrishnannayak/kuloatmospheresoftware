var delhiCenter = [28.6139, 77.2090];
var maxDistance = 0.30;

var maxBounds = [
    [delhiCenter[0] - maxDistance, delhiCenter[1] - maxDistance],
    [delhiCenter[0] + maxDistance, delhiCenter[1] + maxDistance]
];

var map = L.map('map', {
    zoomControl: true,
    maxZoom: 28,
    minZoom: 11,
    maxBounds: maxBounds,
    maxBoundsViscosity: 0.8
}).setView(delhiCenter, 11);

map.setMaxBounds(maxBounds);

var hash = new L.Hash(map);
        map.attributionControl.setPrefix('<a href="https://github.com/tomchadwin/qgis2web" target="_blank">qgis2web</a> &middot; <a href="https://leafletjs.com" title="A JS library for interactive maps">Leaflet</a> &middot; <a href="https://qgis.org">QGIS</a>');
        var autolinker = new Autolinker({truncate: {length: 30, location: 'smart'}});
        var measureControl = new L.Control.Measure({
            position: 'topleft',
            primaryLengthUnit: 'meters',
            secondaryLengthUnit: 'kilometers',
            primaryAreaUnit: 'sqmeters',
            secondaryAreaUnit: 'hectares'
        });
        measureControl.addTo(map);
        document.getElementsByClassName('leaflet-control-measure-toggle')[0]
        .innerHTML = '';
        document.getElementsByClassName('leaflet-control-measure-toggle')[0]
        .className += ' fas fa-ruler';
        var bounds_group = new L.featureGroup([]);
        function setBounds() {
    if (bounds_group.getLayers().length > 0) {
        map.fitBounds(bounds_group.getBounds());
    }
}
        map.createPane('pane_GoogleSatellite_0');
        map.getPane('pane_GoogleSatellite_0').style.zIndex = 401;
        var layer_GoogleSatellite_0 = L.tileLayer('https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
            pane: 'pane_GoogleSatellite_0',
            opacity: 1.0,
            attribution: '',
            minZoom: 10,
            maxZoom: 28,
            minNativeZoom: 0,
            maxNativeZoom: 19
        });
        layer_GoogleSatellite_0;
        map.addLayer(layer_GoogleSatellite_0);
        map.createPane('pane_GoogleMaps_1');
        map.getPane('pane_GoogleMaps_1').style.zIndex = 401;
        var layer_GoogleMaps_1 = L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
            pane: 'pane_GoogleMaps_1',
            opacity: 1.0,
            attribution: '',
            minZoom: 10,
            maxZoom: 28,
            minNativeZoom: 0,
            maxNativeZoom: 19
        });
        layer_GoogleMaps_1;
        map.addLayer(layer_GoogleMaps_1);
        map.createPane('pane_OpenStreetMap_2');
        map.getPane('pane_OpenStreetMap_2').style.zIndex = 400;
        var layer_OpenStreetMap_2 = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            pane: 'pane_OpenStreetMap_2',
            opacity: 1.0,
            attribution: '',
            minZoom: 10,
            maxZoom: 28,
            minNativeZoom: 0,
            maxNativeZoom: 19
        });
        layer_OpenStreetMap_2;
        map.addLayer(layer_OpenStreetMap_2);
        function pop_ward_3(feature, layer) {
            var popupContent = '<table>\
                    <tr>\
                        <th scope="row">ward_name</th>\
                        <td>' + (feature.properties['ward_name'] !== null ? autolinker.link(feature.properties['ward_name'].toLocaleString()) : '') + '</td>\
                    </tr>\
                    <tr>\
                        <th scope="row">ward_no</th>\
                        <td>' + (feature.properties['ward_no'] !== null ? autolinker.link(feature.properties['ward_no'].toLocaleString()) : '') + '</td>\
                    </tr>\
                </table>';
            layer.bindPopup(popupContent, {maxHeight: 400});
        }

        function style_ward_3_0() {
            return {
                pane: 'pane_ward_3',
                opacity: 1,
                color: 'rgba(35,192,0,1.0)',
                dashArray: '',
                lineCap: 'butt',
                lineJoin: 'miter',
                weight: 2.0, 
                fill: true,
                fillOpacity: 1,
                fillColor: 'rgba(219,255,153,0.1411764705882353)',
                interactive: true,
            }
        }
        map.createPane('pane_ward_3');
        map.getPane('pane_ward_3').style.zIndex = 403;
        map.getPane('pane_ward_3').style['mix-blend-mode'] = 'normal';
        var layer_ward_3 = new L.geoJson(json_ward_3, {
            attribution: '',
            interactive: true,
            dataVar: 'json_ward_3',
            layerName: 'layer_ward_3',
            pane: 'pane_ward_3',
            onEachFeature: pop_ward_3,
            style: style_ward_3_0,
        });
        bounds_group.addLayer(layer_ward_3);
        map.addLayer(layer_ward_3);
        function pop_zone_4(feature, layer) {
            var popupContent = '<table>\
                    <tr>\
                        <th scope="row">zone_name</th>\
                        <td>' + (feature.properties['zone_name'] !== null ? autolinker.link(feature.properties['zone_name'].toLocaleString()) : '') + '</td>\
                    </tr>\
                </table>';
            layer.bindPopup(popupContent, {maxHeight: 400});
        }

        function style_zone_4_0() {
            return {
                pane: 'pane_zone_4',
                opacity: 1,
                color: 'rgba(255,35,35,1.0)',
                dashArray: '',
                lineCap: 'butt',
                lineJoin: 'miter',
                weight: 3.0, 
                fill: true,
                fillOpacity: 1,
                fillColor: 'rgba(243,166,178,0.0)',
                interactive: true,
            }
        }
        map.createPane('pane_zone_4');
        map.getPane('pane_zone_4').style.zIndex = 404;
        map.getPane('pane_zone_4').style['mix-blend-mode'] = 'normal';
        var layer_zone_4 = new L.geoJson(json_zone_4, {
            attribution: '',
            interactive: true,
            dataVar: 'json_zone_4',
            layerName: 'layer_zone_4',
            pane: 'pane_zone_4',
            onEachFeature: pop_zone_4,
            style: style_zone_4_0,
        });
        bounds_group.addLayer(layer_zone_4);
        map.addLayer(layer_zone_4);
        var osmGeocoder = new L.Control.Geocoder({
            collapsed: true,
            position: 'topleft',
            text: 'Search',
            title: 'Testing'
        }).addTo(map);
        document.getElementsByClassName('leaflet-control-geocoder-icon')[0]
        .className += ' fa fa-search';
        document.getElementsByClassName('leaflet-control-geocoder-icon')[0]
        .title += 'Search for a place';
        var baseMaps = {};
        L.control.layers(baseMaps,{'<img src="legend/zone_4.png" /> zone': layer_zone_4,'<img src="legend/ward_3.png" /> ward': layer_ward_3,"Google Maps": layer_GoogleMaps_1,"Google Satellite": layer_GoogleSatellite_0,"OpenStreetMap": layer_OpenStreetMap_2,}).addTo(map);
        setBounds();
        var i = 0;
        layer_ward_3.eachLayer(function(layer) {
            var context = {
                feature: layer.feature,
                variables: {}
            };
            layer.bindTooltip((layer.feature.properties['ward_name'] !== null?String('<div style="color: #325f00; font-size: 10pt; font-family: \'Arial\', sans-serif;">' + layer.feature.properties['ward_name']) + '</div>':''), {permanent: true, offset: [-0, -16], className: 'css_ward_3'});
            labels.push(layer);
            totalMarkers += 1;
              layer.added = true;
              addLabel(layer, i);
              i++;
        });
        var i = 0;
        layer_zone_4.eachLayer(function(layer) {
            var context = {
                feature: layer.feature,
                variables: {}
            };
            layer.bindTooltip((layer.feature.properties['zone_name'] !== null?String('<div style="color: #c83232; font-size: 18pt; font-weight: bold; font-family: \'Arial\', sans-serif;">' + layer.feature.properties['zone_name']) + '</div>':''), {permanent: true, offset: [-0, -16], className: 'css_zone_4'});
            labels.push(layer);
            totalMarkers += 1;
              layer.added = true;
              addLabel(layer, i);
              i++;
        });
        resetLabels([layer_ward_3,layer_zone_4]);
        map.on("zoomend", function(){
            resetLabels([layer_ward_3,layer_zone_4]);
        });
        map.on("layeradd", function(){
            resetLabels([layer_ward_3,layer_zone_4]);
        });
        map.on("layerremove", function(){
            resetLabels([layer_ward_3,layer_zone_4]);
        });