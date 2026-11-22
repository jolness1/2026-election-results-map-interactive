import define1 from "/@eidietrich/how-montanas-2014-2023-legislative-map-has-shaped-montana-h.js?v=3&resolutions=a4587ba2a61ad2fa@1192";
import define2 from "/@eidietrich/geojson-mapping-rig.js?v=3&resolutions=a4587ba2a61ad2fa@1192";

function _1(md){return(
md`# Montana's 2022 election results, precinct by precinct

Precinct-level election results for 2022 Montana House races. Project for Montana Free Press.`
)}

function _updateDate(){return(
new Date("2022-11-23T17:09:54.353Z")
)}

function _interactiveMapEmbed(html,$0,legend,selRace,interactiveMap,timeFormat,updateDate){return(
html`<div>
  <style>
    .mapboxgl-popup {
      font-size: "14px";
      line-height: 1.2em;
      padding: 0.2em 0.5em;
      opacity: 0.9;
      max-width: 300px;
      z-index: 100;
    }
    .tooltip-hed {
      font-weight: bold;
      font-size: 1.2em;
    }
    .tooltip-section {
      margin-top: 0.5em;
    }
  .viz-container {
    font-family: Arial, sans-serif;
    font-size: 14px;
  }
  .legend-container {
    max-width: 600px;
    margin: auto;
  }
  .viz-note {
    font-size: 0.9em;
    font-style: italic;
  }
  .viz-container form {
    max-width: 1000px;
    font-weight: bold;
  }
  .viz-container-inner {
    margin: auto;
    width: 100%;
    max-width: 1000px;
  }
    
  </style>
  <div class="viz-container">
  <div class="viz-container-inner">
  <h4 class="viz-hed">Montana's 2022 votes by precinct</h4>
  <div>${$0}</div>
  <div class="legend-container">${legend({ race: selRace, noteText: "" })}</div>
  <div class="viz-note">Zoom in to see small urban precincts. Note that one precinct in Pondera County is split between western and eastern U.S. House districts.</div>
  ${interactiveMap}
  <div class="viz-note">Data: Montana Secretary of State unofficial election results available ${timeFormat(
    updateDate
  )}.</div>
  </div>
</div>
</div>`
)}

function _selRace(Inputs,races){return(
Inputs.radio(races, {label: "Select race to map", format: x => x.label, value: races[0]})
)}

function* _interactiveMap(html,width,mapboxgl,selRace,counties,reservations,precincts,voteMarginFill,makeTooltip,invalidation)
{
  let container = html`<div style='height:${width > 400 ? '600' : '400'}px;' />`;

  // Give the container dimensions.
  yield container;

  // Create the \`map\` object with the mapboxgl.Map constructor, referencing
  // the container div
  let map = new mapboxgl.Map({
    container,
    center: [-111, 46.5993736,],
    zoom: 5,
    minZoom: 4,
    maxZoom: 14,
    style: "mapbox://styles/mapbox/light-v10",
    scrollZoom: true,
    pitchWithRotate: false,
    dragRotate: false,
  });
  map.addControl(new mapboxgl.NavigationControl({showCompass: false}), "top-right");
  map.on('load', () => {
    container.value = map
    const bbox = [[-115.8, 44.4], [-104, 49]];
      map.fitBounds(bbox, {
      padding: {top: 25, bottom:25, left: 40, right: 25}
    });
    map.addSource('border',{
      'type': 'geojson',
      'data': selRace.border,
    })
    map.addSource('counties',{
      'type': 'geojson',
      'data': counties,
    })
    map.addSource('reservations',{
      'type': 'geojson',
      'data': reservations,
    })
    // map.addSource('house-districts',{
    //   'type': 'geojson',
    //   'data': hds,
    // })
    // map.addSource('house-district-labels',{
    //   'type': 'geojson',
    //   'data': hdCentroids,
    // }),
    map.addSource('precincts',{
      'type': 'geojson',
      'data': precincts,
    })
    
    map.addLayer({
      'id': 'precinct-fills',
      'type': 'fill',
      'source': 'precincts',
      'paint': {
        'fill-color': voteMarginFill['fill-color'],
        'fill-opacity': voteMarginFill['fill-opacity'],
      },
      'filter': ['==', 'precinctHasRace', true]
    })

    map.addLayer({
      'id': 'county-lines',
      'type': 'line',
      'source': 'counties',
      'paint': {
        'line-color': 'white',
        'line-width': 1,
      },
    })
    
    map.addLayer({
      'id': 'reservations-line-1',
      'type': 'line',
      'source': 'reservations',
      'paint': {
        'line-color': '#e6ab02',
        'line-width': 1.5,
      },
    })
    map.addLayer({
      'id': 'reservations-line-2',
      'type': 'line',
      'source': 'reservations',
      'paint': {
        'line-color': '#e6ab02',
        'line-width': 0.5,
        'line-offset': 2,
      },
    })

    map.addLayer({
      'id': 'vote-district-border',
      'type': 'line',
      'source': 'border',
      'paint': {
        'line-color': '#222',
        'line-width': 3,
      },
    })

    
    
    // map.addLayer({
    //   'id': 'house-district-lines',
    //   'type': 'line',
    //   'source': 'house-districts',
    //   'paint': {
    //     'line-color': 'white',
    //     'line-width': 1,
    //   },
    // })

    // for interactivity only
    // map.addLayer({
    //   'id': 'house-district-fills',
    //   'type': 'fill',
    //   'source': 'house-districts',
    //   'paint': {
    //     'fill-color': 'white',
    //     'fill-opacity': 0,
    //   },
    // })
    map.addLayer({
      'id': 'precinct-hover',
      'type': 'line',
      'source': 'precincts',
      'paint': {
        'line-color': 'black',
        'line-width': 2,
        'line-opacity': [
          'case',
          ['boolean', ['feature-state', 'hover'], false],
          1,
          0
        ],
      }
    })
    
    // map.addLayer({
    //   'id': 'labels',
    //   'type': 'symbol',
    //   'source': 'house-district-labels',
    //   'layout': {
    //     'text-field': ['get', 'district'],
    //     'text-font': [
    //       'Open Sans Semibold',
    //       'Arial Unicode MS Bold',
    //     ],
        
    //     'text-anchor': 'center',
    //     'text-justify': 'center',
    //   },
    //   'paint': {
    //     'text-color': 'white',
    //     'text-halo-color': 'black',
    //     'text-halo-width': 2,
    //   },
    // })

    
  })


  // Hover interactivity 
  // Adapted from https://docs.mapbox.com/mapbox-gl-js/example/hover-styles/
  // And https://docs.mapbox.com/mapbox-gl-js/example/popup-on-hover/
  let hoveredDistrictId = null
  const popup = new mapboxgl.Popup({
    closeButton: false,
    closeOnClick: false,
    offset: 20,
  });

  map.on('click', 'precinct-fills', (e) => {
    console.table(e.features[0].properties)
  })
  
  // feature state for the feature under the mouse.
  map.on('mousemove', 'precinct-fills', (e) => {
    if (e.features.length > 0) {
      map.getCanvas().style.cursor = 'pointer';
      
      // Hover interactivity
      if (hoveredDistrictId !== null) {
        map.setFeatureState(
          { source: 'precincts', id: hoveredDistrictId },
          { hover: false }
        )
      }
      hoveredDistrictId = e.features[0].id
      map.setFeatureState(
          { source: 'precincts', id: hoveredDistrictId },
          { hover: true }
      )

      // Tooltip
      const description = makeTooltip(e.features[0].properties)
      popup.setLngLat(e.lngLat).setHTML(description).addTo(map);
    }
  })
   
  map.on('mouseleave', 'precinct-fills', () => {
    // hover effect
    if (hoveredDistrictId !== null) {
      map.setFeatureState(
        { source: 'precincts', id: hoveredDistrictId },
        { hover: false }
      );
    }
    hoveredDistrictId = null;

    // tooltip
    map.getCanvas().style.cursor = '';
    popup.remove();
  });

  
  
  // Be careful to clean up the map's resources using \`map.remove()\` whenever
  // this cell is re-evaluated.
  invalidation.then(() => map.remove());
}


function _legend(html,voteMarginScales,d3,colorScales){return(
({ race, noteText }) => {
  // console.log(race.candidates)
  return html`<svg font-family="Arial" font-size="14" width=600 height=120 viewbox="0 0 600 120">
<text font-size="12" x=0 y=14 font-style="italic">Percentage points in precinct-level victory margin</text>

<g transform="translate(10,20)">
  <text font-size="11" x=110 y=14></text>
  ${voteMarginScales.steps.map(
    (d, i) =>
      `<text font-size="11" x=${158 + 34 * i} y=14>${d3.format(".0%")(
        d
      )}+</text>`
  )}
</g>

${race.candidates.map((c, i) => {
  return `<g transform="translate(0,${40 + 20 * i})">
  <text x=0 y=14 font-weight="bold" fill=${colorScales[c.key](1)}>${
    c.name
  }</text>
  ${voteMarginScales[`colors${c.key}`].map((color, i) => {
    return `<rect x=${
      130 + 34 * i
    } y=0 height=18 width=34 fill="${color}" opacity="0.6"/>`;
  })}
</g>`;
})}

<g transform="translate(445, 5)">
	<rect x="0" y="0" fill="none" stroke="#E5AC23" stroke-width="2" stroke-miterlimit="10" width="42" height="21"/>
	<rect x="2" y="2" fill="none" stroke="#E5AC23" stroke-width="0.75" stroke-miterlimit="10" width="38" height="17"/>
  <text x="50" y="10">American Indian</text>
  <text x="50" y="25">Reservations</text>
</g>


<g transform="translate(0,${40 + race.candidates.length * 20})">
  <text font-size=12 font-style="italic" x=0 y=14>${noteText}</text>
</g>
<svg>`;
}
)}

async function _precincts(FileAttachment,topojson,precinctLevel22Results,selRace)
{
  // const raw = await FileAttachment("precincts-simplified@1.topojson").json()
  const raw = await FileAttachment("mt-2022-voting-precincts-2022@1.topojson").json()
  const geojsoned = topojson.feature(raw, raw.objects.precincts)

  const matchClean = val => String(val).replace('&','and').toUpperCase()
    // manual merge error cleaning
    .replace('MISSOULA-SENIOR CNTR 91','MISSOULA-SENIOR CIT 91')
    .replace('MISSOULA-SENIOR CNTR 95','MISSOULA-SENIOR CIT 95')
    .replace('MISSOULA-SENIOR CNTR 95','MISSOULA-SENIOR CIT 95')
    .replace('CUSTER-WASHINGTON SCH','CUSTER-WASHINGTON')
    .replace('CUSTER-HIGHLAND PARK SCH','CUSTER-HIGHLAND PARK')
    .replace('CUSTER-JEFFERSON SCH','CUSTER-JEFFERSON')
    .replace('CUSTER-KNOWLTON SCH','CUSTER-KNOWLTON')

  
  
  return {
    ...geojsoned,
    features: geojsoned.features.map((f, i) => {

      const featureKey = `${f.properties.COUNTY}-${f.properties.NAME}`
      const match = precinctLevel22Results.find(d => matchClean(d.key) === matchClean(featureKey))
      if (!match) {
        if (!['Lake-NA','Flathead-NA'].includes(featureKey)) console.warn(`Missing match for ${featureKey}`)
        return { ...f }
      }

      const matchRace = match.races.find(d => d.race === selRace.key) || {}
      matchRace.precinctHasRace = (matchRace.totalVotes > 0)

      const nonpartisanCandidatePartyLabels = {
            'JIM RICE': 'NP1',
            'BILL DALTON': 'NP2',
            'INGRID GUSTAFSON': 'NP1',
            'JAMES BROWN': 'NP2',
          }
      
      const cleanWinnerParty = match => {
        if (!matchRace.winnerParty) return null
        if (matchRace.winnerParty === 'tie') return 'Tie'
        // handle nonpartisan judicial candidates
        if (matchRace.winnerParty === 'Non-Partisan') {
          return nonpartisanCandidatePartyLabels[matchRace.winnerName]
        }
        else return matchRace.winnerParty.slice(0,1)
      }

      return {
        id: i, // Mapbox needs this for hover effects?
        ...f,
        properties: {
          key: match.key,
          county: f.properties.COUNTY,
          precinct: match.precinct,
          race: selRace.key,
          raceLabel: selRace.label,
          // races: match.races,
          hd: f.properties.HOUSE,
          sd: f.properties.SENATE,
          ...matchRace,
          winnerParty: cleanWinnerParty(match),
          winnerName: matchRace.winnerName === 'tie' ? 'TIE' : matchRace.winnerName,
          candidates: matchRace.candidates && matchRace.candidates.map(c => ({
            ...c,
            party: c.party !== 'Non-Partisan' ? 
              c.party.slice(0,1) :
              nonpartisanCandidatePartyLabels[c.candidate]
          })) || [],
        }
      }
    })
  }
}


async function _precinctLevel22Results(FileAttachment)
{
  const zipFiles = await FileAttachment("nested-precinct-results-2022.zip").zip()
  const raw = zipFiles.file("nested-precinct-results-2022.json").json()
  return raw
}


function _makeTooltip(d3,colorScales){return(
properties => {
  const data = properties
  if (!data.precinctHasRace) return `<div></div>`
  const { county, precinct, raceLabel, totalVotes,
         winnerParty, winnerName, winnerMargin, winnerPercentMargin,
      } = data
  const candidates = JSON.parse(data.candidates)
  
  const nFormat = d3.format(',.0f')
  const pFormat = d3.format('.0%')
  
  return `<div class="tooltip">
<div class="tooltip-hed">
  <div>${data.county} County</div>
  <div>${data.precinct}</div>
</div>

<div class="tooltip-section">
  <div><em>${raceLabel}</em></div>
  
</div>

<div class="tooltip-section">
  <div><strong style="color: ${colorScales[winnerParty](10000)};">${winnerName}</strong> won by</div>
  <div>by <strong>${nFormat(winnerMargin)}</strong> votes (a <strong>${pFormat(winnerPercentMargin)}</strong> margin)</div>
</div>

<div class="tooltip-section">
<div><strong>${nFormat(totalVotes)}</strong> votes cast</div>
${candidates.map(c => `<div style="color: ${colorScales[c.party](10000)};"> <strong>${nFormat(c.votes)} (${pFormat(c.votePercent)})</strong> - ${c.candidate} (${c.party})</div>`).join('')}
</div>

</div>`
}
)}

function _selMetric(){return(
'winnerPercentMargin'
)}

function _voteMarginScales(selMetric){return(
{
  steps: {
    // "winnerVotes": [20, 50, 100, 250, 1000],
    // "winnerMargin": [20, 50, 100, 250, 500],
    // "winnerPercent": [0.02, 0.05, 0.1, 0.3, 0.5],
    "winnerPercentMargin": [0.05, 0.1, 0.2, 0.3, 0.5],
  }[selMetric],
  colorsR: ['#fcbba1','#fc9272','#fb6a4a','#ef3b2c','#cb181d','#a50f15'],
  colorsD: ['#c6dbef','#9ecae1','#6baed6','#4292c6','#2171b5','#08519c'],
  colorsL: ['#d9d9d9','#bdbdbd','#969696','#737373','#525252','#252525'],
  colorsI: ['#c7e9c0','#a1d99b','#74c476','#41ab5d','#238b45','#006d2c'],
  colorsNP1: ['#dadaeb','#bcbddc','#9e9ac8','#807dba','#6a51a3','#54278f'],
  colorsNP2: ['#fdd0a2','#fdae6b','#fd8d3c','#f16913','#d94801','#a63603'],
  colorsY: ['#c7e9c0','#a1d99b','#74c476','#41ab5d','#238b45','#006d2c'],
  colorsN: ['#fdd0a2','#fdae6b','#fd8d3c','#f16913','#d94801','#a63603'],
}
)}

function _colorScales(d3,voteMarginScales){return(
{
  D: d3.scaleThreshold().domain(voteMarginScales.steps).range(voteMarginScales.colorsD),
  R: d3.scaleThreshold().domain(voteMarginScales.steps).range(voteMarginScales.colorsR),
  L: d3.scaleThreshold().domain(voteMarginScales.steps).range(voteMarginScales.colorsL),
  I: d3.scaleThreshold().domain(voteMarginScales.steps).range(voteMarginScales.colorsI),
  NP1: d3.scaleThreshold().domain(voteMarginScales.steps).range(voteMarginScales.colorsNP1),
  NP2: d3.scaleThreshold().domain(voteMarginScales.steps).range(voteMarginScales.colorsNP2),
  Y: d3.scaleThreshold().domain(voteMarginScales.steps).range(voteMarginScales.colorsY),
  N: d3.scaleThreshold().domain(voteMarginScales.steps).range(voteMarginScales.colorsN),
  Tie: d => '#444',
}
)}

function _mapBoxGLColorSteps(){return(
(key, thresholds, colorRange) => {
  if ((colorRange.length - 1) !== thresholds.length) throw 'Threshold array must be one item smaller than colorRange array'
  let stepArray = []
  thresholds.forEach((t, i) => {
    if (i === 0) stepArray.push(colorRange[0])
    stepArray.push(t)
    stepArray.push(colorRange[i+1])
  })
  return [
    'step',
    [
      'get',
      key,
    ],
    ...stepArray,
  ]
}
)}

function _voteMarginFill(mapBoxGLColorSteps,selMetric,voteMarginScales){return(
{
    "fill-color": [
        "match",
        ["get", "winnerParty" ],
        'tie', '#fff',
      
        "D", mapBoxGLColorSteps(selMetric, voteMarginScales.steps, voteMarginScales.colorsD),
        "R", mapBoxGLColorSteps(selMetric, voteMarginScales.steps, voteMarginScales.colorsR),
        "I", mapBoxGLColorSteps(selMetric, voteMarginScales.steps, voteMarginScales.colorsI),
        
        "NP1", mapBoxGLColorSteps(selMetric, voteMarginScales.steps, voteMarginScales.colorsNP1),
        "NP2", mapBoxGLColorSteps(selMetric, voteMarginScales.steps, voteMarginScales.colorsNP2),
        
        "Y", mapBoxGLColorSteps(selMetric, voteMarginScales.steps, voteMarginScales.colorsY),
        "N", mapBoxGLColorSteps(selMetric, voteMarginScales.steps, voteMarginScales.colorsN),
      
        "#ddd"
    ],
    "fill-opacity": 0.6
}
)}

function _topojson(require){return(
require('topojson')
)}

async function _mapboxgl(require,html)
{
  const gl = await require("mapbox-gl@2.10.0");
  if (!gl.accessToken) {
    gl.accessToken =
      "REDACTED_PUBLIC_REFERENCE_TOKEN";
    const href = await require.resolve("mapbox-gl@2.10.0/dist/mapbox-gl.css");
    document.head.appendChild(html`<link href=${href} rel=stylesheet>`);
  }
  return gl;
}


async function _usHouseDistricts(FileAttachment)
{
  const raw = await FileAttachment("congressional-district-boundaries.json").json()
  return {
    mt01: {...raw, features: raw.features.filter(d => d.properties.ID == 1)},
    mt02: {...raw, features: raw.features.filter(d => d.properties.ID == 2)},
  }
}


function _races(usHouseDistricts,state){return(
[
  {
    key: 'us-house-west', label: 'U.S. House #1 (west)',
    border: usHouseDistricts.mt01,
    candidates: [
      {key: 'R', name: 'Ryan Zinke (R)'},
      {key: 'D', name: 'Monica Tranel (D)'},
      {key: 'L', name: 'John Lamb (L)'},
      ],
   },
  {key: 'us-house-east', label: 'U.S. House #2 (east)', border: usHouseDistricts.mt02,
    candidates: [
      {key: 'R', name: 'Matt Rosendale (R)',},
      {key: 'D', name: 'Penny Ronning (D)'},
      {key: 'I', name: 'Gary Buchanan (I)'},
      {key: 'L', name: 'Sam Rankin (L)'},
    ],
  },
  {key: 'supco-1', label: 'MT Supreme Court #1', border: state,
    candidates: [
      {key: 'NP1', name: 'Jim Rice',},
      {key: 'NP2', name: 'Bill D\'Alton'},
    ],
  },
  {key: 'supco-2', label: 'MT Supreme Court #2', border: state,
    candidates: [
      {key: 'NP1', name: 'Ingrid Gustafson',},
      {key: 'NP2', name: 'James Brown'},
    ],
  },
  {key: 'ci-48', label: 'C-48', border: state,
    candidates: [
      {key: 'Y', name: 'Yes on C-48'},
      {key: 'N', name: 'No on C-48'},
    ],
  },
  {key: 'lr-131', label: 'LR-131', border: state,
    candidates: [
      {key: 'Y', name: 'Yes on LR-131'},
      {key: 'N', name: 'No on LR-131'},
    ],
  },
]
)}

function _timeFormat(d3){return(
d => d3.timeFormat('%-m/%-d/%y')(d)
)}

export default function define(runtime, observer) {
  const main = runtime.module();
  function toString() { return this.url; }
  const fileAttachments = new Map([
    ["mt-2022-voting-precincts-2022@1.topojson", {url: "https://static.observableusercontent.com/files/8b408c27f4f99b018977e90aacd02892391336c47121bda37848fe045fada3adf8ab78e5842ea56453b9005ab4ebf8fe99ada7aa376ec05d2d9d2256b1d28a7d", mimeType: "application/octet-stream", toString}],
    ["congressional-district-boundaries.json", {url: "https://static.observableusercontent.com/files/7a53a9057acd8ad5a0cf23b49d8faa1c5877ddcc21dfb5042ab5a1fa1dc2a3c40e321e20121d65ffefaf441e088a85b5a9fd9fc44bbc238590085fc1eebe2a92", mimeType: "application/json", toString}],
    ["nested-precinct-results-2022.zip", {url: "https://static.observableusercontent.com/files/df80eaeb504dac9da283ef9a87de240488670298605137bc357980a35f73aec62c5901a3782d7abc6ceafb8fe323b947e9b0e1e823f6236bfd8adaf8cc96c6ed", mimeType: "application/zip", toString}]
  ]);
  main.builtin("FileAttachment", runtime.fileAttachments(name => fileAttachments.get(name)));
  main.variable(observer()).define(["md"], _1);
  main.variable(observer("updateDate")).define("updateDate", _updateDate);
  main.variable(observer("interactiveMapEmbed")).define("interactiveMapEmbed", ["html","viewof selRace","legend","selRace","interactiveMap","timeFormat","updateDate"], _interactiveMapEmbed);
  main.variable(observer("viewof selRace")).define("viewof selRace", ["Inputs","races"], _selRace);
  main.variable(observer("selRace")).define("selRace", ["Generators", "viewof selRace"], (G, _) => G.input(_));
  main.variable(observer("interactiveMap")).define("interactiveMap", ["html","width","mapboxgl","selRace","counties","reservations","precincts","voteMarginFill","makeTooltip","invalidation"], _interactiveMap);
  main.variable(observer("legend")).define("legend", ["html","voteMarginScales","d3","colorScales"], _legend);
  main.variable(observer("precincts")).define("precincts", ["FileAttachment","topojson","precinctLevel22Results","selRace"], _precincts);
  main.variable(observer("precinctLevel22Results")).define("precinctLevel22Results", ["FileAttachment"], _precinctLevel22Results);
  main.variable(observer("makeTooltip")).define("makeTooltip", ["d3","colorScales"], _makeTooltip);
  main.variable(observer("selMetric")).define("selMetric", _selMetric);
  main.variable(observer("voteMarginScales")).define("voteMarginScales", ["selMetric"], _voteMarginScales);
  main.variable(observer("colorScales")).define("colorScales", ["d3","voteMarginScales"], _colorScales);
  main.variable(observer("mapBoxGLColorSteps")).define("mapBoxGLColorSteps", _mapBoxGLColorSteps);
  main.variable(observer("voteMarginFill")).define("voteMarginFill", ["mapBoxGLColorSteps","selMetric","voteMarginScales"], _voteMarginFill);
  const child1 = runtime.module(define1);
  main.import("colors", child1);
  main.import("historicData", child1);
  const child2 = runtime.module(define2);
  main.import("counties", child2);
  main.import("reservations", child2);
  main.import("state", child2);
  const child3 = runtime.module(define2);
  main.import("map", child3);
  main.import("FeatureLayer", child3);
  main.variable(observer("topojson")).define("topojson", ["require"], _topojson);
  main.variable(observer("mapboxgl")).define("mapboxgl", ["require","html"], _mapboxgl);
  main.variable(observer("usHouseDistricts")).define("usHouseDistricts", ["FileAttachment"], _usHouseDistricts);
  main.variable(observer("races")).define("races", ["usHouseDistricts","state"], _races);
  main.variable(observer("timeFormat")).define("timeFormat", ["d3"], _timeFormat);
  return main;
}
