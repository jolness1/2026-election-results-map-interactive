"""Snapshot archived SOS county workbooks using only Python's standard library.

This is deliberately separate from live-election fetching. Never rewrites upstream.
"""
import argparse
import gzip
import hashlib
import json
import re
import subprocess
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

NS = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
REL = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'


def workbook(path):
    with zipfile.ZipFile(path) as z:
        shared = []
        if 'xl/sharedStrings.xml' in z.namelist():
            shared = [''.join(n.itertext()) for n in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('s:si', NS)]
        links = {r.attrib['Id']: r.attrib['Target'] for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
        for sheet in ET.fromstring(z.read('xl/workbook.xml')).findall('s:sheets/s:sheet', NS):
            target = links[sheet.attrib[REL]]
            name = target.lstrip('/') if target.startswith('/') else 'xl/' + target
            rows = []
            for row in ET.fromstring(z.read(name)).findall('s:sheetData/s:row', NS):
                cells = {}
                for cell in row:
                    col = re.match('[A-Z]+', cell.attrib['r'])[0]
                    index = 0
                    for char in col:
                        index = index * 26 + ord(char) - 64
                    val = cell.find('s:v', NS)
                    value = val.text if val is not None else None
                    if cell.attrib.get('t') == 's':
                        value = shared[int(value)]
                    elif cell.attrib.get('t') == 'inlineStr':
                        value = ''.join(cell.find('s:is', NS).itertext())
                    cells[index - 1] = value
                rows.append(cells)
            yield sheet.attrib['name'], rows


def contest(title):
    t = re.sub(r'\s+', ' ', title).strip().upper()
    if t == 'UNITED STATES SENATOR': return 'us-senate', 'U.S. Senate', 'statewide'
    if t.startswith('UNITED STATES REPRESENTATIVE'):
        if re.search(r'\b1ST\b', t): return 'us-house-west', 'U.S. House 1', 'statewide'
        if re.search(r'\b2ND\b', t): return 'us-house-east', 'U.S. House 2', 'statewide'
    if t == 'SUPREME COURT CHIEF JUSTICE': return 'supreme-court-chief', 'Supreme Court Chief Justice', 'judicial'
    m = re.fullmatch(r'SUPREME COURT JUSTICE #(\d+)', t)
    if m: return 'supreme-court-' + m[1], 'Supreme Court Justice #' + m[1], 'judicial'
    m = re.fullmatch(r'PUBLIC SERVICE COMMISSIONER,? DISTRICT (\d+)', t)
    if m: return 'psc-' + m[1], 'Public Service Commission ' + m[1], 'psc'
    m = re.match(r'CI-(\d+) A CONSTITUTIONAL AMENDMENT', t)
    if m: return 'ci-' + m[1], 'CI-' + m[1], 'ballot'
    m = re.fullmatch(r'CONSTITUTIONAL AMENDMENT NO\. (\d+)', t)
    if m: return 'ci-' + m[1], 'Constitutional Amendment ' + m[1], 'ballot'
    m = re.fullmatch(r'LEGISLATIVE REFERENDUM NO\. (\d+)', t)
    if m: return 'lr-' + m[1], 'Legislative Referendum ' + m[1], 'ballot'
    return None


def count(value):
    if value is None or not re.fullmatch(r'\d+', value):
        raise ValueError(f'Invalid vote count: {value!r}')
    return int(value)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', default='../sos-election-data-interface')
    parser.add_argument('--year', type=int, choices=[2022, 2024])
    args = parser.parse_args()
    root = Path(args.repo)
    counties = sorted(f['properties']['NAME'].upper() for f in json.loads(Path('public/data/counties.geojson').read_text())['features'])
    sha = subprocess.check_output(['git', '-C', str(root), 'rev-parse', 'HEAD'], text=True).strip()
    for year in [args.year] if args.year else [2022, 2024]:
        rows, totals, sheets, files = [], [], [], []
        for number, county in enumerate(counties):
            path = Path(f'sos-data/{year}/general/precinct-results-by-county/CTYALL Results({number + (year == 2022)}).xlsx')
            content = (root / path).read_bytes()
            files.append({'path': str(path), 'sha256': hashlib.sha256(content).hexdigest()})
            for sheet, cells in workbook(root / path):
                header = next((i for i, r in enumerate(cells) if r.get(1) == 'Precinct'), None)
                if header is None: raise ValueError(f'No precinct header: {path}:{sheet}')
                title = cells[header].get(0, '')
                meta = contest(title)
                if not meta: continue
                if cells[0].get(0) != f'{year} Unofficial General Election Results':
                    raise ValueError(f'Unexpected election/status: {path}:{sheet}')
                race, label, kind = meta
                source = {'county': county, 'race': race, 'race_name': label, 'type': kind}
                sheets.append({**source, 'file': str(path), 'sheet': sheet, 'title': title,
                               'header': cells[0][0], 'reporting': cells[2].get(0), 'downloadedAt': cells[3].get(0)})
                columns = []
                for col, value in sorted(cells[header].items()):
                    if col < 2 or value is None: continue
                    parts = value.split('\n')
                    columns.append((col, parts[0].strip(), parts[1].strip() if len(parts) > 1 else ''))
                total_found = False
                for values in cells[header + 1:]:
                    precinct = values.get(1)
                    if precinct is None: continue
                    for col, candidate, party in columns:
                        record = {**source, 'candidate': candidate, 'party': party, 'votes': count(values.get(col))}
                        if precinct == 'TOTALS': totals.append(record)
                        else: rows.append({**record, 'precinct': precinct})
                    if precinct == 'TOTALS': total_found = True
                if not total_found: raise ValueError(f'No county totals: {path}:{sheet}')
        aggregate = None
        if year == 2024:
            path = Path('outputs/2024/general/2024-general-statewide-vote-counts.csv')
            content = (root / path).read_bytes()
            files.append({'path': str(path), 'sha256': hashlib.sha256(content).hexdigest()})
            aggregate = content.decode('utf8')
        snapshot = {'year': year, 'status': 'unofficial', 'rows': rows, 'totals': totals, 'sheets': sheets,
                    'statewideCSV': aggregate, 'source': {'repository': 'https://github.com/mtfreepress/sos-election-data-interface', 'commit': sha, 'files': files}}
        dest = Path(f'sources/history/{year}/workbooks.json.gz')
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(gzip.compress((json.dumps(snapshot, separators=(',', ':'), sort_keys=True)+'\n').encode(), mtime=0))
        print(f'{year}: {len(rows)} precinct candidate records; {len(totals)} independent county totals; {len(sheets)} contest sheets')


if __name__ == '__main__': main()
