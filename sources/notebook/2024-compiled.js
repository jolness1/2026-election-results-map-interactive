import define1 from "/d/1fc1201ae31cebe4@260.js?v=3&resolutions=b19fe54876802441@2618";
import define2 from "/@eidietrich/how-montanas-2014-2023-legislative-map-has-shaped-montana-h.js?v=3&resolutions=b19fe54876802441@2618";

function _1(md){return(
md`# Montana's 2024 election results, precinct by precinct

Precinct-level election results for 2022 Montana House races. Project for Montana Free Press.`
)}

function _updateDate(){return(
new Date("2024-11-18T13:40:00.000Z")
)}

function _interactiveMapEmbed(html,$0,$1,width,mobileLegend,selRace,legend,interactiveMap,timeFormat,updateDate){return(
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
      width: 1000px;
      position: relative;
      left: 50%;
      transform: translateX(-50%);
    }
    .legend-container {
      max-width: 1000px;
      margin: auto;
      margin-left: 25%;
      height: 135px;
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
      min-width: 360px;
      max-width: 1000px;
    }

    @media only screen and (max-width: 600px) {
        .viz-container {
        font-family: Arial, sans-serif;
        font-size: 14px;
        width: 360px;
        position: relative;
        left: 50%;
        transform: translateX(-50%);
      }
      .legend-container {
        max-width: 400px;
        margin: auto;
        margin-left: 0%;
        height: 200px;
      }
      .race-selector {
        max-width: 400px;
      }
    }
  </style>
  <div class="viz-container">
    <div class="viz-container-inner">
      <h4 class="viz-hed">Montana's 2024 votes by county and precinct</h4>
      <div class="race-selector">
        <div>${$0}</div>
        <div>${$1}</div>
      </div>
      <div class="legend-container">
        ${
          width < 600
            ? mobileLegend({ race: selRace, noteText: "" })
            : legend({ race: selRace, noteText: "" })
        }
      </div>
      <div class="viz-note">Zoom in to see small urban precincts. Note that one precinct in Pondera County is split between western and eastern U.S. House districts.</div>
      ${interactiveMap}
      <div class="viz-note">Data: Montana Secretary of State unofficial election results available ${timeFormat(updateDate)}.</div>
    </div>
  </div>
</div>`
)}

function* _interactiveMap(html,width,mapboxgl,selRace,counties,reservations,state,precincts,countyResults,voteMarginFill,makeTooltip,invalidation)
{
  let container = html`<div style='height:${width > 600 ? '600' : '400'}px; flex-grow: 1;' />`;
  yield container;
  
  // Precise Montana bounds
  const montanaBounds = [[-116.2, 44.1], [-103.8, 49.2]];
  const mobileMontanaBounds = [[-116.2, 42.1], [-103.8, 51.2]];

  // Dynamic zoom level and bounds based on screen width
  const zoomLevelCutoff = width > 600 ? 6 : 4.5;
  const mapCenter = [-110, 46.5]; // Adjusted center point
  
  let map = new mapboxgl.Map({
    container,
    center: mapCenter,
    zoom: width > 600 ? 5 : 3, // Reduced zoom levels for both mobile and desktop 
    minZoom: width > 600 ? 5 : 3, // Match initial zoom for min zoom
    maxZoom: 14,
    style: "mapbox://styles/mapbox/light-v10",
    scrollZoom: true,
    pitchWithRotate: false,
    dragRotate: false,
    bounds: width > 600 ? montanaBounds : mobileMontanaBounds,
    maxBounds: width > 600 ?montanaBounds: mobileMontanaBounds
  });
  
  map.addControl(new mapboxgl.NavigationControl({showCompass: false}), "top-right");
  
  map.on('load', () => {
    container.value = map;
    
    map.fitBounds(montanaBounds, { 
      padding: width > 600 ? 
        { top: 25, bottom: 25, left: 40, right: 25 } : 
        { top: 1, bottom: 1, left: 1, right: 1 } // Reduced padding for mobile
    });

    map.addSource('border', { 'type': 'geojson', 'data': selRace.border });
    map.addSource('counties', { 'type': 'geojson', 'data': counties });
    map.addSource('reservations', { 'type': 'geojson', 'data': reservations });
    map.addSource('state', { 'type': 'geojson', 'data': state });
    map.addSource('precincts', { 'type': 'geojson', 'data': precincts });
    map.addSource('countyData', { 'type': 'geojson', 'data': countyResults });
    // Add layers for precincts, counties, and other elements
    map.addLayer({
      'id': 'precinct-fills',
      'type': 'fill',
      'source': 'precincts',
      'paint': {
        'fill-color': voteMarginFill['fill-color'],
        'fill-opacity': voteMarginFill['fill-opacity'],
      },
      'filter': [
        'any',
        ['==', ['get', 'precinctHasRace'], true],
        ['==', ['get', 'key'], 'FLATHEAD_PCT_56'],
  ]
    });

    map.addLayer({
        'id': 'county-fills',
        'type': 'fill',
        'source': 'countyData',
        'paint': {
          'fill-color': voteMarginFill['fill-color'],
          'fill-opacity': 0.0000001,
        },
        'maxzoom': zoomLevelCutoff,
        'filter': ['==', 'countyHasRace', true]
      });

    map.addLayer({
      'id': 'county-lines',
      'type': 'line',
      'source': 'counties',
      'paint': { 'line-color': 'white', 'line-width': 1 }
    });

    map.addLayer({
      'id': 'reservations-line-1',
      'type': 'line',
      'source': 'reservations',
      'paint': { 'line-color': '#e6ab02', 'line-width': 1.5 }
    });

    map.addLayer({
      'id': 'state-border-static',
      'type': 'line',
      'source': 'state',
      'paint': { 'line-color': '#999999', 'line-width': 3 }
    });

    map.addLayer({
      'id': 'vote-district-border',
      'type': 'line',
      'source': 'border',
      'paint': { 'line-color': '#222', 'line-width': 3 }
    });

    // Hover effect layers
    map.addLayer({
      'id': 'precinct-hover',
      'type': 'line',
      'source': 'precincts',
      'paint': {
        'line-color': 'black',
        'line-width': 2,
        'line-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 1, 0]
      }
    });

    map.addLayer({
      'id': 'county-hover',
      'type': 'line',
      'source': 'countyData',
      'paint': {
        'line-color': 'black',
        'line-width': 2,
        'line-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 1, 0]
      },
      'maxzoom': zoomLevelCutoff
    });
  });

  // tooltip & highlighting
  let hoveredDistrictId = null;
  const popup = new mapboxgl.Popup({ closeButton: false, closeOnClick: false, offset: 20 });

  map.on('mousemove', (e) => {
    const currentZoom = map.getZoom();
    const layerId = currentZoom >= zoomLevelCutoff ? 'precinct-fills' : 'county-fills';
    const features = map.queryRenderedFeatures(e.point, { layers: [layerId] });
  
    if (features.length > 0) {
      const feature = features[0];
      
      const description = makeTooltip(feature.properties);
  
      if (layerId === 'precinct-fills') {
        if (hoveredPrecinctId !== null && hoveredPrecinctId !== feature.id) {
          map.setFeatureState({ source: 'precincts', id: hoveredPrecinctId }, { hover: false });
        }
        hoveredPrecinctId = feature.id;
        map.setFeatureState({ source: 'precincts', id: hoveredPrecinctId }, { hover: true });
      } else if (layerId === 'county-fills') {
        if (hoveredCountyId !== null && hoveredCountyId !== feature.id) {
          map.setFeatureState({ source: 'countyData', id: hoveredCountyId }, { hover: false });
        }
        hoveredCountyId = feature.id;
        map.setFeatureState({ source: 'countyData', id: hoveredCountyId }, { hover: true });
      }
  
      map.getCanvas().style.cursor = 'pointer';
      popup.setLngLat(e.lngLat).setHTML(description).addTo(map);
    }
  });


  let hoveredPrecinctId = null;
  let hoveredCountyId = null;

  const removeHoverState = (source) => {
    if (source === 'precincts' && hoveredPrecinctId !== null) {
      map.setFeatureState({ source: 'precincts', id: hoveredPrecinctId }, { hover: false });
      hoveredPrecinctId = null;
    } else if (source === 'countyData' && hoveredCountyId !== null) {
      map.setFeatureState({ source: 'countyData', id: hoveredCountyId }, { hover: false });
      hoveredCountyId = null;
    }
    map.getCanvas().style.cursor = '';
    popup.remove();
  };


  map.on('mouseleave', 'precinct-fills', () => removeHoverState('precincts'));
  map.on('mouseleave', 'county-fills', () => removeHoverState('countyData'));

  map.on('zoomend', () => {
    removeHoverState('precincts');
    removeHoverState('countyData');
  });


  // cleanup to avoid issues
  invalidation.then(() => map.remove());
}


function _selectedType(Inputs){return(
Inputs.radio(
  ["federal", "state", "supreme-court", "psc", "amendment"],
  {
    label: "Select race type",
    value: "federal",
    format: type => ({
      federal: "Federal",
      state: "State",
      "supreme-court": "Supreme Court",
      psc: "Public Service Commission",
      amendment: "Ballot Initiative"
    }[type])
  }
)
)}

function _selRace(Inputs,races,selectedType){return(
Inputs.radio(
  races.filter(race => race.type === selectedType),
  { label: "Select race", format: x => x.label, value: races.find(race => race.type === selectedType) }
)
)}

function _mobileLegend(cleanedStatewideResults,html,voteMarginScales,d3,colorScales){return(
({ race, noteText }) => {
  const raceKey = race.key || race;
  const raceResults = cleanedStatewideResults[raceKey] || { candidates: [] };

  const nameX = 10;
  const asteriskOffset = 10;
  const scaleWidth = 30;
  const scaleTextWidth = 34;
  const scaleStartX = 150;
  const scaleTextStartX = 153;
  const percentageX = 155;
  const containerWidth = 400;
  const containerHeight = 300;

  const winnerName = raceResults.candidates.reduce((winner, candidate) => {
    return candidate.percentage > winner.percentage ? candidate : winner;
  }, { percentage: -Infinity });

  return html`
    <svg font-family="Arial" font-size="14" width="${containerWidth}" height="${containerHeight}" viewbox="0 0 ${containerWidth} ${containerHeight}">
      <g transform="translate(0,0)">
        <text font-size="12" x="0" y="14" font-style="italic">Percentage points in precinct-level victory margin</text>
        <text font-size="32" x="-3" y="44" font-style="italic">*</text>
        <text font-size="12" x="14" y="30" font-style="italic">denotes overall winner</text>
      </g>

      <g transform="translate(10,40)">
        <text font-size="11" x="70" y="14"></text>
        ${voteMarginScales.steps.map(
          (d, i) =>
            `<text font-size="11" x=${scaleTextStartX + scaleTextWidth * i} y="14">${d3.format(".0%")(d)}+</text>`
        ).join('')}
      </g>

      ${race.candidates.map((c, i) => {
        const statewideCandidate = raceResults.candidates.find(
          candidate => candidate.name === c.name
        );
        const percentage = statewideCandidate ? `${statewideCandidate.percentage.toFixed(1)}%` : "";
        const candidateColor = colorScales[c.key](1);
          
        return `<g transform="translate(0,${62 + 25 * i})">
          ${winnerName.name === c.name ? 
            `<text x="${nameX - asteriskOffset}" y="24" font-size="26" font-weight="bold" fill="${candidateColor}">*</text>` : 
            ''}
          <text x="${nameX}" y="14" font-weight="bold" fill="${candidateColor}">
            ${c.name}
          </text>
          ${voteMarginScales[`colors${c.key}`].map((color, j) => {
            return `<rect x="${scaleStartX + scaleWidth * j}" y="0" height="18" width="${scaleWidth}" fill="${color}" opacity="0.6"/>`;
          }).join('')}
          <text font-weight="bold" x="${percentageX}" y="14" fill="${candidateColor}">${percentage}</text>
        </g>`;
      }).join('')}

      <g transform="translate(10,${70 + race.candidates.length * 25})">
        <rect x="0" y="0" fill="none" stroke="#E5AC23" stroke-width="2" stroke-miterlimit="10" width="42" height="21"/>
        <rect x="2" y="2" fill="none" stroke="#E5AC23" stroke-width="0.75" stroke-miterlimit="10" width="38" height="17"/>
        <text x="50" y="10">American Indian</text>
        <text x="50" y="25">Reservations</text>
      </g>

      <g transform="translate(0,${120 + race.candidates.length * 25})">
        <text font-size="12" font-style="italic" x="0" y="14">${noteText}</text>
      </g>
    </svg>`;
}
)}

function _legend(cleanedStatewideResults,html,voteMarginScales,d3,colorScales){return(
({ race, noteText }) => {
  const raceKey = race.key || race;
  const raceResults = cleanedStatewideResults[raceKey] || { candidates: [] };

  const nameX = 10; 
  const asteriskOffset = 10;
  const scaleWidth = 34;
  // higher values move scale/percent right, lower moves them left
  const scaleStartX = 165;
  const percentageX = 375;

  const winnerName = raceResults.candidates.reduce((winner, candidate) => {
    return candidate.percentage > winner.percentage ? candidate : winner;
  }, { percentage: -Infinity });

  return html`
    <svg font-family="Arial" font-size="14" width="650" height="160" viewbox="0 0 650 160">
      <g transform="translate(0,0)">
        <text font-size="12" x="0" y="14" font-style="italic">Percentage points in precinct-level victory margin</text>
        <text font-size="32" x="-3" y="44" font-style="italic">*</text><text font-size="12" x="14" y="30" font-style="italic">denotes overall winner</text>
      </g>

      <g transform="translate(10,20)">
        <text font-size="11" x="110" y="14"></text>
        ${voteMarginScales.steps.map(
          (d, i) =>
            `<text font-size="11" x=${scaleStartX + 28 + scaleWidth * i} y="14">${d3.format(".0%")(d)}+</text>`
        ).join('')}
      </g>

      ${race.candidates.map((c, i) => {
        const statewideCandidate = raceResults.candidates.find(
          candidate => candidate.name === c.name
        );
        const percentage = statewideCandidate ? `${statewideCandidate.percentage.toFixed(1)}%` : "";
        const candidateColor = colorScales[c.key](1);

        return `<g transform="translate(0,${40 + 20 * i})">
          ${winnerName.name === c.name ? 
            `<text x="${nameX - asteriskOffset}" y="24" font-size="26" font-weight="bold" fill="${candidateColor}">*</text>` : 
            ''}
          <text x="${nameX}" y="14" font-weight="bold" fill="${candidateColor}">
            ${c.name}
          </text>
          ${voteMarginScales[`colors${c.key}`].map((color, j) => {
            return `<rect x="${scaleStartX + scaleWidth * j}" y="0" height="18" width="${scaleWidth}" fill="${color}" opacity="0.6"/>`;
          }).join('')}
          <text font-weight="bold" x="${percentageX}" y="14" fill="${candidateColor}">${percentage}</text>
        </g>`;
      }).join('')}

      <g transform="translate(445, 5)">
        <rect x="0" y="0" fill="none" stroke="#E5AC23" stroke-width="2" stroke-miterlimit="10" width="42" height="21"/>
        <rect x="2" y="2" fill="none" stroke="#E5AC23" stroke-width="0.75" stroke-miterlimit="10" width="38" height="17"/>
        <text x="50" y="10">American Indian</text>
        <text x="50" y="25">Reservations</text>
      </g>

      <g transform="translate(0,${40 + race.candidates.length * 20})">
        <text font-size="12" font-style="italic" x="0" y="14">${noteText}</text>
      </g>
    </svg>`;
}
)}

function _9(md){return(
md`### Map Data`
)}

function _races(state,usHouseDistricts,pscDistricts){return(
[
  // 2024 –– commented for testing
// –––––– Federal Offices –––––––
  {
    key: 'us-senate', 
    label: 'U.S Senate',
    border: state,
    type: 'federal',
    candidates: [
      { key: 'D', name: 'Jon Tester (D)'},
      { key: 'R', name: 'Tim Sheehy (R)'},
      { key: 'L', name: 'Sid Daoud (L)'},
      { key: 'G', name: 'Robert Barb (G)'},
    ],
  },
  {key: 'us-house-west', 
    label: 'U.S. House #1 (west)',
    border: usHouseDistricts.mt01,
    type: 'federal',
    candidates: [
      {key: 'D', name: 'Monica Tranel (D)'},
      {key: 'R', name: 'Ryan Zinke (R)'},
      {key: 'L', name: 'Dennis Hayes (L)'},
      ],
   },
  {key: 'us-house-east', 
   label: 'U.S. House #2 (east)', 
   border: usHouseDistricts.mt02, 
   type: 'federal',
    candidates: [
      {key: 'D', name: 'John Driscoll (D)'},
      {key: 'R', name: 'Troy Downing (R)',},
    ],
  },
// –––––– State Offices –––––––
  {key: 'governor', 
   label: 'Governor',
    border: state,
    type: 'state',
    candidates: [
      {key: 'D', name: 'Ryan Busse (D)'},
      {key: 'R', name: 'Greg Gianforte (R)'},
      {key: 'L', name: 'Kaiser Leib (L)'},
      ],
   },
  {key: 'sos', label: 'Secretary of State',
    type: 'state',
    type: state,
    candidates: [
      {key: 'D', name: 'Jesse Mullen (D)'},
      {key: 'R', name: 'Christi Jacobsen (R)'},
      {key: 'L', name: 'John Lamb (L)'},
      ],
   },
  {key: 'ag', label: 'Attorney General', border: state,
   type: 'state',
    candidates: [
      {key: 'D', name: 'Ben Alke (D)'},
      {key: 'R', name: 'Austin Knudsen (R)',},
    ],
  },
  {key: 'si-opi', label: 'State Superintendent', border: state,
   type: 'state',
    candidates: [
      {key: 'D', name: 'Shannon O\'Brien (D)'},
      {key: 'R', name: 'Susie Hedalen (R)',},
    ],
  },
  {key: 'state-audit', label: 'State Auditor', border: state,
   type: 'supreme-court',
   type: 'state',
    candidates: [
      {key: 'D', name: 'John Repke (D)'},
      {key: 'R', name: 'James Brown (R)',},
    ],
  },
  // –––––– Court Offices –––––––
  {key: 'supco-chief', label: 'MT Supreme Court Chief Justice', border: state,
   type: 'supreme-court',
    candidates: [
      {key: 'NP1', name: 'Jerry Lynch',},
      {key: 'NP2', name: 'Cory Swanson'},
    ],
  },
  {key: 'supco-3', label: 'MT Supreme Court #3', border: state,
   type: 'supreme-court',
    candidates: [
      {key: 'NP1', name: 'Katherine Bidegaray',},
      {key: 'NP2', name: 'Dan Wilson'},
    ],
  },
  {key: 'supco-clerk', label: 'Clerk of the State Supreme Court',
    border: state,
    type: 'supreme-court',
    candidates: [
      {key: 'D', name: 'Erin Farris-Olsen (D)'},
      {key: 'R', name: 'Bowen Greenwood (R)'},
      {key: 'L', name: 'Roger Roots (L)'},
      ],
   },
  // –––––– Public Service Comission –––––––
  {key: 'psc-2', label: 'Public Service Commission #2',
    border: pscDistricts.psc02,
    type: 'psc',
    candidates: [
      {key: 'D', name: 'Susan Bilo (D)'},
      {key: 'R', name: 'Brad Molnar (R)',},
      ],
   },
  {key: 'psc-3', label: 'Public Service Commission #3', border: pscDistricts.psc03,
   type: 'psc',
    candidates: [
      {key: 'D', name: 'Leonard Williams (D)'},
      {key: 'R', name: 'Jeff Welborn (R)',},
    ],
  },
  {key: 'psc-4', label: 'Public Service Commission #4', border: pscDistricts.psc04,
   type: 'psc',
    candidates: [
      {key: 'R', name: 'Jennifer Fielder (R)',},
      {key: 'I', name: 'Elena Evans (I)'},
    ],
  },
  // –––––– Constitutional Ammendments –––––––
  {key: 'ci-126', label: 'C-126', border: state,
   type: 'amendment',
    candidates: [
      {key: 'Y', name: 'Yes on C-126'},
      {key: 'N', name: 'No on C-126'},
    ],
  },
  {key: 'ci-127', label: 'C-127', border: state,
   type: 'amendment',
    candidates: [
      {key: 'Y', name: 'Yes on C-127'},
      {key: 'N', name: 'No on C-127'},
    ],
  },
  {key: 'ci-128', label: 'C-128', border: state,
   type: 'amendment',
    candidates: [
      {key: 'Y', name: 'Yes on C-128'},
      {key: 'N', name: 'No on C-128'},
    ],
  }
]
)}

function _countyResults(countyAggregation,counties,selRace)
{
  const countyData = countyAggregation;

  const matchClean = (val) => String(val).replace('&', 'and').toUpperCase();

  return {
    type: "FeatureCollection",
    features: counties.features.map((f, i) => {
      const countyName = matchClean(f.properties.NAME);
      const match = countyData[countyName];

      if (!match) {
        console.warn(`Missing match for ${countyName}`);
        return { ...f };
      }

      const matchRace = match.races[selRace.key] || {};
      const hasRace = (matchRace.totalVotes > 0);

       const nonpartisanCandidatePartyLabels = {
        'JEREMIAH LYNCH': 'NP1',
        'CORY SWANSON': 'NP2',
        'KATHERINE BIDEGARAY': 'NP1',
        'DAN WILSON': 'NP2',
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
        id: i,
        type: "Feature",
        geometry: f.geometry,
        properties: {
          key: countyName,
          county: countyName,
          race: selRace.key,
          raceLabel: selRace.label,
          totalVotes: matchRace.totalVotes || 0,
          winnerParty: cleanWinnerParty(matchRace.winnerParty) || null,
          winnerName: matchRace.winnerName === 'tie' ? 'TIE' : matchRace.winnerName || null,
          winnerVotes: matchRace.winnerVotes || 0,
          winnerMargin: matchRace.winnerMargin || 0,
          winnerPercent: matchRace.winnerPercent || 0,
          winnerPercentMargin: matchRace.winnerPercentMargin || 0,
          countyHasRace: hasRace,
          candidates: Object.entries(matchRace.candidates || {}).map(([candidateName, data]) => ({
            candidate: candidateName,
            party: data.party !== 'Non-Partisan' ? 
              data.party.slice(0, 1) :
              nonpartisanCandidatePartyLabels[candidateName] || 'Unknown', // Use NP label or fallback
            votes: data.votes || 0,
            votePercent: data.votePercent || 0
          }))
        }
      };
    })
  };
}


async function _precincts(FileAttachment,topojson,precinctLevel24Results,selRace)
{
  const raw = await FileAttachment("2024-voting-precincts.topojson").json()
  
  const geojsoned = topojson.feature(raw, raw.objects.VotingPrecincts)

  const matchClean = val => {
  let result = String(val)
    .toUpperCase()
    .replace('&','and')
    .replace(/[^A-Z0-9]/g, '_');
    
  const broadReplacements = {
    'FLATHEAD_PRECINCT': 'FLATHEAD_PCT',
    'LEWIS_AND_CLARK_PCT_0': 'LEWIS_AND_CLARK_PRECINCT_',
    'LEWIS_AND_CLARK_PCT': 'LEWIS_AND_CLARK_PRECINCT',
    'MADISON_BIG_SKY_HD_': 'MADISON_BIG_SKY_HD',
    'PHILLIPS_PCT_11': 'PHILLIPS_PCT_11_',
    'RAVALLI_PCT': 'RAVALLI_PRECINCT',
    'SWEET_GRASS_PRECINCT_': 'SWEET_GRASS_PCT_0'
  };

  Object.entries(broadReplacements).forEach(([from, to]) => {
    result = result.replace(from, to);
  });

  // Handle exact matches
  const exactMatches = {
    "BEAVERHEAD_PRECINCT_01": "BEAVERHEAD_PRECINCT_01___D_CITY",
    "BEAVERHEAD_PRECINCT_02": "BEAVERHEAD_PRECINCT_02___D_RURAL",
    "BEAVERHEAD_PRECINCT_03": "BEAVERHEAD_PRECINCT_03___D_RURAL",
    "BEAVERHEAD_PRECINCT_04": "BEAVERHEAD_PRECINCT_04___LIMA",
    "BEAVERHEAD_PRECINCT_05": "BEAVERHEAD_PRECINCT_05___DELL",
    "BEAVERHEAD_PRECINCT_06": "BEAVERHEAD_PRECINCT_06___D_CITY",
    "BEAVERHEAD_PRECINCT_07": "BEAVERHEAD_PRECINCT_07___D_RURAL",
    "BEAVERHEAD_PRECINCT_08": "BEAVERHEAD_PRECINCT_08___GRANT",
    "BEAVERHEAD_PRECINCT_09": "BEAVERHEAD_PRECINCT_09___D_RURAL",
    "BEAVERHEAD_PRECINCT_12": "BEAVERHEAD_PRECINCT_12___D_CITY",
    "BEAVERHEAD_PRECINCT_14": "BEAVERHEAD_PRECINCT_14___D_CITY",
    "BEAVERHEAD_PRECINCT_17": "BEAVERHEAD_PRECINCT_17___REICHLE",
    "BEAVERHEAD_PRECINCT_19": "BEAVERHEAD_PRECINCT_19___POLARIS",
    "BEAVERHEAD_PRECINCT_20": "BEAVERHEAD_PRECINCT_20___JACKSON",
    "BEAVERHEAD_PRECINCT_21": "BEAVERHEAD_PRECINCT_21___WISDOM",
    "BEAVERHEAD_PRECINCT_23": "BEAVERHEAD_PRECINCT_23___WISE_RIVER",
    "BLAINE_TURNER_1": "BLAINE_BIG_FLAT_1",
    "CARBON_P_1": "CARBON_P_1_ROCKVALE_SILESIA",
    "CARBON_P_3": "CARBON_P_3_RURAL_JOLIET_BOYD",
    "CARBON_P_5": "CARBON_P_5_RURAL_BRIDGER",
    "CARBON_P_6": "CARBON_P_6_BELFRY_BEARCREEK",
    "CARBON_P_7": "CARBON_P_7_ROBERTS",
    "CARBON_P_8": "CARBON_P_8_RED_LODGE_WARD_2",
    "CARBON_P_9": "CARBON_P_9_RED_LODGE_WARD_2",
    "CARBON_P_10": "CARBON_P_10_RED_LODGE_WARD_3",
    "CARBON_P_11": "CARBON_P_11_RURAL_RED_LODGE",
    "CARBON_P_15": "CARBON_P_15_FROMBERG_EDGAR",
    "CARBON_P_16": "CARBON_P_16_LUTHER_ROSCOE",
    "CARBON_P_4": "CARBON_P_4_TOWN_OF_BRIDGER",
    "CARBON_P_2": "CARBON_P_2_TOWN_OF_JOLIET",
    "CUSTER_KNOWLTON_SCH": "CUSTER_KNOWLTON",
    "FLATHEAD_PCT_1": "FLATHEAD_PCT_01",
    "FLATHEAD_PCT_2": "FLATHEAD_PCT_02",
    "FLATHEAD_PCT_3": "FLATHEAD_PCT_03",
    "FLATHEAD_PCT_4": "FLATHEAD_PCT_04",
    "FLATHEAD_PCT_5": "FLATHEAD_PCT_05",
    "FLATHEAD_PCT_6": "FLATHEAD_PCT_06",
    "FLATHEAD_PCT_7": "FLATHEAD_PCT_07",
    "FLATHEAD_PCT_8": "FLATHEAD_PCT_08",
    "FLATHEAD_PCT_9": "FLATHEAD_PCT_09",
    "LAKE_ARL_01": "LAKE_ARL_01_HD91",
    "LAKE_BEA_01": "LAKE_BEA_01_HD12",
    "LAKE_CHA_01": "LAKE_CHA_01_HD91",
    "LAKE_DAY_01": "LAKE_DAY_01_HD12",
    "LAKE_FER_01": "LAKE_FER_01_HD12",
    "LAKE_PAB_01": "LAKE_PAB_01_HD13",
    "LAKE_PAB_02": "LAKE_PAB_02_HD15",
    "LAKE_POL_01": "LAKE_POL_01_HD12",
    "LAKE_POL_02": "LAKE_POL_02_HD13",
    "LAKE_POL_03": "LAKE_POL_03_HD13",
    "LAKE_POL_04": "LAKE_POL_04_HD13",
    "LAKE_POL_05": "LAKE_POL_05_HD13",
    "LAKE_POL_06": "LAKE_POL_06_HD13",
    "LAKE_POL_07": "LAKE_POL_07_HD13",
    "LAKE_POL_08": "LAKE_POL_08_HD12",
    "LAKE_RON_01": "LAKE_RON_01_HD91",
    "LAKE_RON_02": "LAKE_RON_02_HD15",
    "LAKE_RON_03": "LAKE_RON_03_HD13",
    "LAKE_STI_01": "LAKE_STI_01_HD91",
    "LAKE_STI_02": "LAKE_STI_02_HD15",
    "LAKE_SWA_01": "LAKE_SWA_01_HD12",
    "LAKE_SWA_02": "LAKE_SWA_02_HD15",
    "PHILLIPS_PCT_11__S1": "PHILLIPS_PCT_11_NE",
    "PHILLIPS_PCT_11__S2": "PHILLIPS_PCT_11_NW",
    "PONDERA_BRADY_19":  "PONDERA_19_BRADY",
    "PONDERA_HEART_BUTTE_20": "PONDERA_20_HEART_BUTTE",
    "PONDERA_DUPUYER_23": "PONDERA_23_DUPUYER",
    "PONDERA_CONRAD_24": "PONDERA_24_CONRAD",
    "PONDERA_CONRAD_27": "PONDERA_27_CONRAD",
    "PONDERA_CONRAD_RURAL_29": "PONDERA_29_CONRAD_RURAL",
    "PONDERA_VALIER_34": "PONDERA_34_VALIER",
    "PONDERA_VALIER__RURAL__35": "PONDERA_35_VALIER_RURAL",
    "ROOSEVELT_22_EAST___NE_WOLF_POINT_RURAL": "ROOSEVELT_22_EAST_AND_NE_WOLF_POINT_RURAL",
    "STILLWATER_COLUMBUS_CITY_PRECINCT_3": "STILLWATER_COLUMBUS_CITY_PCT_3"
  };

  
  return exactMatches[result] || result;
};
  
  const sanitize = val => String(val).toUpperCase().replace(/[^A-Z0-9]/g, '_');

  return {
    ...geojsoned,
    features: geojsoned.features.map((f, i) => {
      const sanitizedCounty = sanitize(f.properties.COUNTY);
      const sanitizedPrecinctC = sanitize(f.properties.NAME);

      const featureKey = `${sanitizedCounty}_${sanitizedPrecinctC}`;
      const match = precinctLevel24Results.find(d => matchClean(d.key) === matchClean(featureKey))
       if (!match) {
          console.warn(`Missing match for ${featureKey}`);
          return { ...f };
        }
      
      const matchRace = match.races.find(d => d.race === selRace.key) || {}
      matchRace.precinctHasRace = (matchRace.totalVotes > 0)

      const nonpartisanCandidatePartyLabels = {
        'JEREMIAH LYNCH': 'NP1',
        'CORY SWANSON': 'NP2',
        'KATHERINE BIDEGARAY': 'NP1',
        'DAN WILSON': 'NP2',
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


function _highestPrecinctMargins(precinctLevel24Results)
{
  let results = [];

  let democratSenate = { margin: -Infinity, entries: [] };
  let republicanSenate = { margin: -Infinity, entries: [] };
  let democratAll = { margin: -Infinity, entries: [] };
  let republicanAll = { margin: -Infinity, entries: [] };

  precinctLevel24Results.forEach(function (precinct) {
    precinct.races.forEach(function (race) {
      let winnerParty = race.winnerParty;
      let winnerPercentMargin = race.winnerPercentMargin;

      if (winnerParty === "Democrat") {
        // Senate race
        if (race.race === "us-senate") {
          if (winnerPercentMargin > democratSenate.margin) {
            democratSenate = { margin: winnerPercentMargin, entries: [{ key: precinct.key, ...race }] };
          } else if (winnerPercentMargin === democratSenate.margin) {
            democratSenate.entries.push({ key: precinct.key, ...race });
          }
        }
        if (winnerPercentMargin > democratAll.margin) {
          democratAll = { margin: winnerPercentMargin, entries: [{ key: precinct.key, ...race }] };
        } else if (winnerPercentMargin === democratAll.margin) {
          democratAll.entries.push({ key: precinct.key, ...race });
        }
      }

      if (winnerParty === "Republican") {
        if (race.race === "us-senate") {
          if (winnerPercentMargin > republicanSenate.margin) {
            republicanSenate = { margin: winnerPercentMargin, entries: [{ key: precinct.key, ...race }] };
          } else if (winnerPercentMargin === republicanSenate.margin) {
            republicanSenate.entries.push({ key: precinct.key, ...race });
          }
        }
        if (winnerPercentMargin > republicanAll.margin) {
          republicanAll = { margin: winnerPercentMargin, entries: [{ key: precinct.key, ...race }] };
        } else if (winnerPercentMargin === republicanAll.margin) {
          republicanAll.entries.push({ key: precinct.key, ...race });
        }
      }
    });
  });

  results.push(
    ...democratSenate.entries,
    ...republicanSenate.entries,
    ...democratAll.entries,
    ...republicanAll.entries
  );

  return results;
}


function _14(md){return(
md`### Input Data/Data Processing`
)}

function _countyWinners(countyAggregation)
{
   const countyResults = {};

  // Loop through each county
  for (const [county, data] of Object.entries(countyAggregation)) {
    const races = data.races;

    countyResults[county] = {};

    // Loop through each race in the county
    for (const [race, raceData] of Object.entries(races)) {
      const candidates = raceData.candidates;
      const totalVotes = raceData.totalVotes;

      let winner = { name: null, party: null, votes: 0, percent: 0 };

      // Find the winner in the county for this race
      for (const [candidateName, candidateData] of Object.entries(candidates)) {
        const votePercent = (candidateData.votes / totalVotes) * 100;
        if (candidateData.votes > winner.votes) {
          winner = {
            name: candidateName,
            party: candidateData.party,
            votes: candidateData.votes,
            percent: votePercent
          };
        }
      }

      // Add the winner and their vote percentage for this race
      countyResults[county][race] = {
        winnerName: winner.name,
        winnerParty: winner.party,
        winnerVotes: winner.votes,
        winnerPercent: winner.percent
      };
    }
  }

  return countyResults;
}


function _sheehyTesterCountyWins(countyAggregation)
{
  let testerWins = 0;
  let sheehyWins = 0;

  for (const [county, data] of Object.entries(countyAggregation)) {
    const usSenateRace = data.races['us-senate'];
    const winnerName = usSenateRace.winnerName;

    if (winnerName === 'JON TESTER') {
      testerWins++;
    } else if (winnerName === 'TIM SHEEHY') {
      sheehyWins++;
    }
  }

  return {
    testerWins,
    sheehyWins
  };
}


function _statewideWinners(countyAggregation)
{
  const statewideResults = {};

  for (const [county, data] of Object.entries(countyAggregation)) {
    const races = data.races;

    for (const [race, raceData] of Object.entries(races)) {
      if (!statewideResults[race]) {
        statewideResults[race] = {
          race,
          totals: {},
          totalVotes: 0,
          winner: { name: null, party: null, votes: 0, percent: 0 },
          percentages: {},
          candidates: {}, // Store party for all candidates
        };
      }

      const candidates = raceData.candidates;

      for (const [candidateName, candidateData] of Object.entries(candidates)) {
        if (!statewideResults[race].totals[candidateName]) {
          statewideResults[race].totals[candidateName] = 0;
        }
        statewideResults[race].totals[candidateName] += candidateData.votes;
        statewideResults[race].totalVotes += candidateData.votes;

        // Add party to candidates list
        if (!statewideResults[race].candidates[candidateName]) {
          statewideResults[race].candidates[candidateName] = {
            party: candidateData.party || null,
          };
        }
      }
    }
  }

  for (const [race, raceData] of Object.entries(statewideResults)) {
    let maxVotes = 0;
    let winner = { name: null, party: null, votes: 0 };

    for (const [candidateName, totalVotes] of Object.entries(raceData.totals)) {
      const percent = (totalVotes / raceData.totalVotes) * 100;
      raceData.percentages[candidateName] = percent;

      if (totalVotes > maxVotes) {
        maxVotes = totalVotes;
        winner = {
          name: candidateName,
          votes: totalVotes,
          percent,
          party: raceData.candidates[candidateName]?.party || null,
        };
      }
    }

    raceData.winner = winner; // Update the winner info
  }

  return statewideResults;
}


function _cleanedStatewideResults(statewideWinners,races){return(
Object.assign(
  {},
  ...Object.entries(statewideWinners).map(([raceKey, raceData]) => {
    const race = races.find(race => race.key === raceKey);

    if (race) {
      const cleanedCandidates = Object.entries(raceData.percentages).map(([candidateName, percentage]) => {
        let party = raceData.candidates[candidateName]?.party || null;
        let hardcodedName = candidateName;

        if (candidateName === "JEREMIAH LYNCH" || candidateName === "KATHERINE BIDEGARAY") {
          party = "NP1";
        } else if (candidateName === "CORY SWANSON" || candidateName === "DAN WILSON") {
          party = "NP2";
        } else {
          party = party?.[0]?.toUpperCase();
        }

        const candidate = race.candidates.find(candidate => candidate.key === party);

        return {
          name: candidate ? candidate.name : hardcodedName,
          party,
          percentage: Math.round(percentage * 10) / 10,
        };
      });

      return { [raceKey]: { race: race.label, candidates: cleanedCandidates } };
    } else {
      return { [raceKey]: { race: raceKey, candidates: [] } };
    }
  })
)
)}

function _precinctLevel24Results(FileAttachment){return(
FileAttachment("nested-precinct-results-2024@7.json").json()
)}

function _countyAggregation(precinctLevel24Results)
{
  const data = precinctLevel24Results;
  const countyResults = {};

  for (const precinct of data) {
    const county = precinct.county;

    if (!countyResults[county]) {
      countyResults[county] = { races: {} };
    }

    for (const raceInfo of precinct.races) {
      const race = raceInfo.race;

      if (!countyResults[county].races[race]) {
        countyResults[county].races[race] = {
          totalVotes: 0,
          candidates: {}
        };
      }

      const raceData = countyResults[county].races[race];

      for (const candidate of raceInfo.candidates) {
        const candidateName = candidate.candidate;

        if (!raceData.candidates[candidateName]) {
          raceData.candidates[candidateName] = {
            party: candidate.party || null,
            votes: 0,
            votePercent: 0
          };
        }

        raceData.candidates[candidateName].votes += candidate.votes;
      }

      raceData.totalVotes = Object.values(raceData.candidates).reduce((sum, c) => sum + c.votes, 0);
    }
  }

  for (const [county, { races }] of Object.entries(countyResults)) {
    for (const [race, raceData] of Object.entries(races)) {
      const totalVotes = raceData.totalVotes;

      if (totalVotes > 0) {
        for (const candidateData of Object.values(raceData.candidates)) {
          candidateData.votePercent = candidateData.votes / totalVotes;
        }

        const sortedCandidates = Object.entries(raceData.candidates)
          .sort((a, b) => b[1].votes - a[1].votes);
        const [winnerName, winnerData] = sortedCandidates[0];
        
        raceData.winnerName = winnerName;
        raceData.winnerParty = winnerData.party;
        raceData.winnerVotes = winnerData.votes;
        raceData.winnerPercent = winnerData.votePercent;

        if (sortedCandidates.length > 1) {
          const secondPlaceVotes = sortedCandidates[1][1].votes;
          raceData.winnerMargin = raceData.winnerVotes - secondPlaceVotes;
          raceData.winnerPercentMargin = raceData.winnerPercent - (secondPlaceVotes / totalVotes);
        } else {
          raceData.winnerMargin = raceData.winnerVotes;
          raceData.winnerPercentMargin = raceData.winnerPercent;
        }
      }
    }
  }

  return countyResults;
}


function _21(md){return(
md`### Map Fill/Tooltips`
)}

function _makeTooltip(d3,colorScales){return(
properties => {
  const data = properties;
  
  // custom tooltip for bob marshall wilderness (PCT 56)
  if (data.key === 'FLATHEAD_PCT_56') {
    return `
      <div class="tooltip">
        <div class="tooltip-hed">
          <div>Flathead County</div>
          <div>Precinct 56</div>
        </div>
        <div class="tooltip-section">
          <div><em>This precinct contains the Bob Marshall Wilderness and doesn't conduct elections</em></div>
        </div>
      </div>`;
  }

  // Early return if no race data is available and it's not FLATHEAD_PCT_56
  if (!data.precinctHasRace && !data.countyHasRace) return `<div></div>`;

  const {
    county = 'Unknown',
    precinct, raceLabel, totalVotes,
    winnerParty, winnerName, winnerMargin, winnerPercentMargin
  } = data;

  const candidates = data.candidates ? JSON.parse(data.candidates) : [];
  const nFormat = d3.format(',.0f');
  const pFormat = d3.format('.0%');
  
  return `<div class="tooltip">
    <div class="tooltip-hed">
      <div>${county} County</div>
      ${precinct ? `<div>${precinct}</div>` : ''}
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
  </div>`;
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
  colorsG: ['#7cc56e','#63ac57','#4b9441','#327c2b','#166515', '#004f00'],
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
  G: d3.scaleThreshold().domain(voteMarginScales.steps).range(voteMarginScales.colorsG),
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

function _timeFormat(d3){return(
d => d3.timeFormat('%-m/%-d/%y')(d)
)}

function _29(md){return(
md`### Generic Mapping Data/Other Imports`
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


function _topojson(require){return(
require('topojson')
)}

async function _pscDistricts(FileAttachment)
{
  // PSC 2 3 & 4
  const raw = await FileAttachment("psc-districts-geo@1.json").json()
  return {
    psc01: {...raw, features: raw.features.filter((_, i) => i === 2)},
    psc02: {...raw, features: raw.features.filter((_, i) => i === 4)},
    psc03: {...raw, features: raw.features.filter((_, i) => i === 3)},
    psc04: {...raw, features: raw.features.filter((_, i) => i === 0)},
    psc05: {...raw, features: raw.features.filter((_, i) => i === 1)},
  }
}


async function _usHDTest(FileAttachment){return(
await FileAttachment("congressional-district-boundaries.json").json()
)}

async function _usHouseDistricts(FileAttachment)
{
  const raw = await FileAttachment("congressional-district-boundaries.json").json()

  return {
    mt01: {...raw, features: raw.features.filter(d => d.properties.ID == 1)},
    mt02: {...raw, features: raw.features.filter(d => d.properties.ID == 2)},
  }
}


export default function define(runtime, observer) {
  const main = runtime.module();
  function toString() { return this.url; }
  const fileAttachments = new Map([
    ["congressional-district-boundaries.json", {url: "https://static.observableusercontent.com/files/7a53a9057acd8ad5a0cf23b49d8faa1c5877ddcc21dfb5042ab5a1fa1dc2a3c40e321e20121d65ffefaf441e088a85b5a9fd9fc44bbc238590085fc1eebe2a92", mimeType: "application/json", toString}],
    ["mt-2022-voting-precincts-2022@1.topojson", {url: "https://static.observableusercontent.com/files/8b408c27f4f99b018977e90aacd02892391336c47121bda37848fe045fada3adf8ab78e5842ea56453b9005ab4ebf8fe99ada7aa376ec05d2d9d2256b1d28a7d", mimeType: "application/octet-stream", toString}],
    ["nested-precinct-results-2022.zip", {url: "https://static.observableusercontent.com/files/df80eaeb504dac9da283ef9a87de240488670298605137bc357980a35f73aec62c5901a3782d7abc6ceafb8fe323b947e9b0e1e823f6236bfd8adaf8cc96c6ed", mimeType: "application/zip", toString}],
    ["aggregated-county-results-2022.json", {url: "https://static.observableusercontent.com/files/61d62ca81fa4295b9f8e74ec1e099af5c103043262c24031020915f380120282d761b359ec5ba9cdc2e875479eb649def9aaed36cb4617d3c69a713e858dc28f", mimeType: "application/json", toString}],
    ["aggregated-county-results-2022@1.json", {url: "https://static.observableusercontent.com/files/61d62ca81fa4295b9f8e74ec1e099af5c103043262c24031020915f380120282d761b359ec5ba9cdc2e875479eb649def9aaed36cb4617d3c69a713e858dc28f", mimeType: "application/json", toString}],
    ["aggregated-county-results-2022@2.json", {url: "https://static.observableusercontent.com/files/b01ef18c28db0c06b24bd6d92e1a088911a68a8f5fef0675f6f720f9b303bcb0038236e4d82451aff24889b0d54ae590a2db81827ce3427e02e84733ee26f338", mimeType: "application/json", toString}],
    ["aggregated-county-results-2022@3.json", {url: "https://static.observableusercontent.com/files/f524f27e9b20ac547143b4a9e0b07f67ba65144f0cdeb26091af5114ab834a2d893aa15aa5e0b9ccc949be9157df55c37b8acb7d6cf7dc9982b1408514fe01f8", mimeType: "application/json", toString}],
    ["aggregated-county-results-2022@4.json", {url: "https://static.observableusercontent.com/files/f524f27e9b20ac547143b4a9e0b07f67ba65144f0cdeb26091af5114ab834a2d893aa15aa5e0b9ccc949be9157df55c37b8acb7d6cf7dc9982b1408514fe01f8", mimeType: "application/json", toString}],
    ["mt-2024-voting-precincts.json", {url: "https://static.observableusercontent.com/files/d4887077aa89d10962fad50cce4ed9ba998ae908e4dd2fb2f3cc32c5169b16e82cb95941a7e7462d6d0c566de6155f269cae611a16e73060cc809eb5fa730e90", mimeType: "application/json", toString}],
    ["mt-2024-voting-precincts.topojson.json", {url: "https://static.observableusercontent.com/files/d4887077aa89d10962fad50cce4ed9ba998ae908e4dd2fb2f3cc32c5169b16e82cb95941a7e7462d6d0c566de6155f269cae611a16e73060cc809eb5fa730e90", mimeType: "application/json", toString}],
    ["mt-2024-voting-precincts@1.topojson.json", {url: "https://static.observableusercontent.com/files/d4887077aa89d10962fad50cce4ed9ba998ae908e4dd2fb2f3cc32c5169b16e82cb95941a7e7462d6d0c566de6155f269cae611a16e73060cc809eb5fa730e90", mimeType: "application/json", toString}],
    ["mt-2024-voting-precincts.topojson", {url: "https://static.observableusercontent.com/files/91dc5fb29847e5ec24f7f15dc03f9c295877ec310b492f12c4f4f404d97769e9f2ad67d2003d049e98f4e8a921222c267c7170d525fcef1509be00c2e21ac499", mimeType: "application/octet-stream", toString}],
    ["mt-2024-voting-precincts@1.topojson", {url: "https://static.observableusercontent.com/files/184292ae99127e39815e06a49e7c5b1905da381dff9af0f7c394f23747cb8085944bd49d69b7f4aa73d6025d20a5cda48e69b14544dbc8ecde5b33821f326017", mimeType: "application/octet-stream", toString}],
    ["nested-precinct-results-2024.json", {url: "https://static.observableusercontent.com/files/5c899d2bb7407b77dd98a218c32712298b5b1dbdd1cbcc709dffd18b92715a8c60a411d25e9742c021fd3a59071f6fc48f234b4fc462342e657f0f5421cef1b2", mimeType: "application/json", toString}],
    ["mt-2024-voting-precincts@2.topojson", {url: "https://static.observableusercontent.com/files/8b08db7e722cd0e39a6609760f03b9dae16876b4f7eeb643988861eed1f8ffad779b60bbfca20afdfb8189c026afe335a730ff7a5ec75083bb61b6f2d00f2257", mimeType: "application/octet-stream", toString}],
    ["nested-precinct-results-2024@1.json", {url: "https://static.observableusercontent.com/files/90272287b49c9cd3d32580b2b7d4a06e9e3b0d41c7ef96013378941f0f8a9f4db31a5a9c8c68fa18177997b0ebbff25b92d1d2baba9679a581fea001a9674baf", mimeType: "application/json", toString}],
    ["nested-precinct-results-2024@2.json", {url: "https://static.observableusercontent.com/files/90272287b49c9cd3d32580b2b7d4a06e9e3b0d41c7ef96013378941f0f8a9f4db31a5a9c8c68fa18177997b0ebbff25b92d1d2baba9679a581fea001a9674baf", mimeType: "application/json", toString}],
    ["mt-2024-voting-precincts@3.topojson", {url: "https://static.observableusercontent.com/files/8b08db7e722cd0e39a6609760f03b9dae16876b4f7eeb643988861eed1f8ffad779b60bbfca20afdfb8189c026afe335a730ff7a5ec75083bb61b6f2d00f2257", mimeType: "application/octet-stream", toString}],
    ["2024-voting-precincts-lat-long.topojson", {url: "https://static.observableusercontent.com/files/253e88465daba0e6c75899991b1666ce8aeeb205fc704ea20fde786236cf33c23d2c16a76042a3b652875f20d73b2d4679a7a7d7e18823cbeb40a1996b49ff14", mimeType: "application/octet-stream", toString}],
    ["nested-precinct-results-2024@3.json", {url: "https://static.observableusercontent.com/files/330a175d87b2f93cd45800acd7c0f6def5603037af33566232a2b28733898cb36e32b8b0eeefa130dbeb7b3dfb2d106c1be5224cb17d4a55ab3e8c98ae2d4388", mimeType: "application/json", toString}],
    ["nested-precinct-results-2024@4.json", {url: "https://static.observableusercontent.com/files/7a5795902f0804c0b4005b124b133ab51cec2f0b25339412e943ad86fb6974c059ba17a78e6c9976d62b58480581d39b12e21ec64cd0d58e208a4edc9b93a250", mimeType: "application/json", toString}],
    ["PublicServiceCommissionDistricts.json", {url: "https://static.observableusercontent.com/files/2aebed98127ed6407d3707079e3ddfdae0d22b150663356c6fe996ccfc408f84773e9e33d359dcc3b127c591793d43586e3ef42a97b6154c9fb25a2c2116297a", mimeType: "application/json", toString}],
    ["psc-districts.json", {url: "https://static.observableusercontent.com/files/83df56f49b6f7f435d671ad50d973d75e53fc3f52ff23d6a912b7464a48edb698261c4f873b6e323f4f55bb92c8ced74e6723ef522dae8a5d29de135b0dd34e0", mimeType: "application/json", toString}],
    ["PublicServiceCommissionDistricts@1.json", {url: "https://static.observableusercontent.com/files/59fb07c54e208f2390d21e365fe9853cba0af046825e3ae63c18d2750083266b93558c2a3288d54690ad7f648d662f0117e635fde7c825e04eecd3c2eb610f10", mimeType: "application/json", toString}],
    ["PublicServiceCommissionDistricts@2.json", {url: "https://static.observableusercontent.com/files/59fb07c54e208f2390d21e365fe9853cba0af046825e3ae63c18d2750083266b93558c2a3288d54690ad7f648d662f0117e635fde7c825e04eecd3c2eb610f10", mimeType: "application/json", toString}],
    ["PublicServiceCommissionDistricts@3.json", {url: "https://static.observableusercontent.com/files/59fb07c54e208f2390d21e365fe9853cba0af046825e3ae63c18d2750083266b93558c2a3288d54690ad7f648d662f0117e635fde7c825e04eecd3c2eb610f10", mimeType: "application/json", toString}],
    ["psc-districts@1.json", {url: "https://static.observableusercontent.com/files/4d75b3256f84b94cc9a09f830e10de181919d707769e24f5afd6ea24969fa8eadaa6a13a598315fc6e532aa7bac9c7725e30489257fdcf4e3c152cc9fd2110a8", mimeType: "application/json", toString}],
    ["psc-districts@2.json", {url: "https://static.observableusercontent.com/files/4d75b3256f84b94cc9a09f830e10de181919d707769e24f5afd6ea24969fa8eadaa6a13a598315fc6e532aa7bac9c7725e30489257fdcf4e3c152cc9fd2110a8", mimeType: "application/json", toString}],
    ["output.geojson", {url: "https://static.observableusercontent.com/files/47d1c0b7a1c0a273ddc4087446941ae54ef8615a3ffaa3f6873a5e599cfb21ac82ad5453a2d104b85b6cff492220d3e706bf8099e702f0a906360c9db8b22dea", mimeType: "application/geo+json", toString}],
    ["PublicServiceCommissionDistricts@4.json", {url: "https://static.observableusercontent.com/files/a89a2ba5b7ef2e1bd63b95191f4170e474ecc0f45e16c617e9233c3f12e371e8d05b9d119afbeaf1fc376e75a2503ff6a24fa328aa24f3301377501733dc1c1b", mimeType: "application/json", toString}],
    ["psc-districts.geojson", {url: "https://static.observableusercontent.com/files/d47c53a11640e129a091f659b02840ecc4fe1c387bec55d0e0edae8e15b64ce80aec2e157e2bac0d2b2a11a66f8c85bf06def9b6574bd942b3147a0f30c730c5", mimeType: "application/geo+json", toString}],
    ["psc-districts-geo.json", {url: "https://static.observableusercontent.com/files/8713ec53d27e3476e3d17287a0ddce291feb09eca566cd71153171b3e32167ab74b2af54779436a4d44ac9ad2dc23d1788988efc611932a33dd6e7cdcd945929", mimeType: "application/json", toString}],
    ["PublicServiceCommissionDistricts@5.json", {url: "https://static.observableusercontent.com/files/a89a2ba5b7ef2e1bd63b95191f4170e474ecc0f45e16c617e9233c3f12e371e8d05b9d119afbeaf1fc376e75a2503ff6a24fa328aa24f3301377501733dc1c1b", mimeType: "application/json", toString}],
    ["psc-districts-geo@1.json", {url: "https://static.observableusercontent.com/files/8f5641499ba536bfe3215933080ac69138ae8dcf3d662054850a65391c950168619bf305857a23d4245edda82d91a4c79672facd8c76fb1c21a94bd637a953c8", mimeType: "application/json", toString}],
    ["nested-precinct-results-2024-1.json", {url: "https://static.observableusercontent.com/files/2a0fa93a8be5618eddd479ae138b9d925734a28afca7bbd394feda38fe87b5b6fd470b79fdd6ccd29b586923ff5161898f854716b332d44f960db2411f51e751", mimeType: "application/json", toString}],
    ["nested-precinct-results-2024@5.json", {url: "https://static.observableusercontent.com/files/e6abbc35e8ef1faee8e77741ff2327b9628a57acc968ffaa1d148d788facf73398c4a4e89fed7a03658b1ac66c193826b50daeb15480320498c6f0dad3ef2c3d", mimeType: "application/json", toString}],
    ["nested-precinct-results-2024@6.json", {url: "https://static.observableusercontent.com/files/391fba84587163b96c198f7db1b5955aac7e125bd8e661dfdcab6d395b3d2e3c12ae602ff061a9dad37236645ae3bcf2a08226b1bc556bdd53b6a43d179a9490", mimeType: "application/json", toString}],
    ["nested-precinct-results-2024@7.json", {url: "https://static.observableusercontent.com/files/ad1f0452f9bb5cf079d53180e3d70354bfbe7f36e26d23835463462514f7ae9dd840d6b2900a17455def83d020d122bf3516b9ce7ebc4001f3360908ac14dddf", mimeType: "application/json", toString}],
    ["2024-voting-precincts.topojson", {url: "https://static.observableusercontent.com/files/f2c9b45b12d2fbc732ead3794b23d7710e1773916930cd9aac06a310ed7e675f39bcd22569d888422842e19ef5dee1a36f4ad1db5624f22136ea8a9d084c9b4a", mimeType: "application/octet-stream", toString}]
  ]);
  main.builtin("FileAttachment", runtime.fileAttachments(name => fileAttachments.get(name)));
  main.variable(observer()).define(["md"], _1);
  main.variable(observer("updateDate")).define("updateDate", _updateDate);
  main.variable(observer("interactiveMapEmbed")).define("interactiveMapEmbed", ["html","viewof selectedType","viewof selRace","width","mobileLegend","selRace","legend","interactiveMap","timeFormat","updateDate"], _interactiveMapEmbed);
  main.variable(observer("interactiveMap")).define("interactiveMap", ["html","width","mapboxgl","selRace","counties","reservations","state","precincts","countyResults","voteMarginFill","makeTooltip","invalidation"], _interactiveMap);
  main.variable(observer("viewof selectedType")).define("viewof selectedType", ["Inputs"], _selectedType);
  main.variable(observer("selectedType")).define("selectedType", ["Generators", "viewof selectedType"], (G, _) => G.input(_));
  main.variable(observer("viewof selRace")).define("viewof selRace", ["Inputs","races","selectedType"], _selRace);
  main.variable(observer("selRace")).define("selRace", ["Generators", "viewof selRace"], (G, _) => G.input(_));
  main.variable(observer("mobileLegend")).define("mobileLegend", ["cleanedStatewideResults","html","voteMarginScales","d3","colorScales"], _mobileLegend);
  main.variable(observer("legend")).define("legend", ["cleanedStatewideResults","html","voteMarginScales","d3","colorScales"], _legend);
  main.variable(observer()).define(["md"], _9);
  main.variable(observer("races")).define("races", ["state","usHouseDistricts","pscDistricts"], _races);
  main.variable(observer("countyResults")).define("countyResults", ["countyAggregation","counties","selRace"], _countyResults);
  main.variable(observer("precincts")).define("precincts", ["FileAttachment","topojson","precinctLevel24Results","selRace"], _precincts);
  main.variable(observer("highestPrecinctMargins")).define("highestPrecinctMargins", ["precinctLevel24Results"], _highestPrecinctMargins);
  main.variable(observer()).define(["md"], _14);
  main.variable(observer("countyWinners")).define("countyWinners", ["countyAggregation"], _countyWinners);
  main.variable(observer("sheehyTesterCountyWins")).define("sheehyTesterCountyWins", ["countyAggregation"], _sheehyTesterCountyWins);
  main.variable(observer("statewideWinners")).define("statewideWinners", ["countyAggregation"], _statewideWinners);
  main.variable(observer("cleanedStatewideResults")).define("cleanedStatewideResults", ["statewideWinners","races"], _cleanedStatewideResults);
  main.variable(observer("precinctLevel24Results")).define("precinctLevel24Results", ["FileAttachment"], _precinctLevel24Results);
  main.variable(observer("countyAggregation")).define("countyAggregation", ["precinctLevel24Results"], _countyAggregation);
  main.variable(observer()).define(["md"], _21);
  main.variable(observer("makeTooltip")).define("makeTooltip", ["d3","colorScales"], _makeTooltip);
  main.variable(observer("selMetric")).define("selMetric", _selMetric);
  main.variable(observer("voteMarginScales")).define("voteMarginScales", ["selMetric"], _voteMarginScales);
  main.variable(observer("colorScales")).define("colorScales", ["d3","voteMarginScales"], _colorScales);
  main.variable(observer("mapBoxGLColorSteps")).define("mapBoxGLColorSteps", _mapBoxGLColorSteps);
  main.variable(observer("voteMarginFill")).define("voteMarginFill", ["mapBoxGLColorSteps","selMetric","voteMarginScales"], _voteMarginFill);
  main.variable(observer("timeFormat")).define("timeFormat", ["d3"], _timeFormat);
  main.variable(observer()).define(["md"], _29);
  main.variable(observer("mapboxgl")).define("mapboxgl", ["require","html"], _mapboxgl);
  main.variable(observer("topojson")).define("topojson", ["require"], _topojson);
  const child1 = runtime.module(define1);
  main.import("counties", child1);
  main.import("cities", child1);
  main.import("highways", child1);
  main.import("lakes", child1);
  main.import("map", child1);
  main.import("FeatureLayer", child1);
  main.import("PointLayer", child1);
  main.import("reservations", child1);
  main.import("state", child1);
  const child2 = runtime.module(define2);
  main.import("colors", child2);
  main.import("historicData", child2);
  const child3 = runtime.module(define1);
  main.import("map", child3);
  main.import("FeatureLayer", child3);
  main.variable(observer("pscDistricts")).define("pscDistricts", ["FileAttachment"], _pscDistricts);
  main.variable(observer("usHDTest")).define("usHDTest", ["FileAttachment"], _usHDTest);
  main.variable(observer("usHouseDistricts")).define("usHouseDistricts", ["FileAttachment"], _usHouseDistricts);
  return main;
}
