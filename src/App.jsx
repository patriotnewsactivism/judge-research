import { useMemo, useState } from "react";

const endpointChoices = [
  "people",
  "positions",
  "political-affiliations",
  "educations",
  "aba-ratings",
  "retention-events",
  "sources"
];

function parseFilterText(input) {
  if (!input.trim()) {
    return [];
  }

  return input
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function formatPersonName(person) {
  const parts = [person?.name_first, person?.name_middle, person?.name_last, person?.name_suffix]
    .map((value) => (value || "").trim())
    .filter(Boolean);

  if (parts.length > 0) {
    return parts.join(" ");
  }

  return person?.name || "Unknown";
}

function formatErrorDetail(detail) {
  if (!detail) {
    return "";
  }
  if (typeof detail === "string") {
    return detail;
  }
  try {
    return JSON.stringify(detail);
  } catch {
    return String(detail);
  }
}

async function fetchJson(path) {
  const candidates = Array.isArray(path) ? path : [path];
  let lastError = null;

  for (const candidate of candidates) {
    try {
      const response = await fetch(candidate);
      const text = await response.text();
      let data = {};
      let parsedAsJson = false;

      if (text) {
        try {
          data = JSON.parse(text);
          parsedAsJson = true;
        } catch {
          parsedAsJson = false;
        }
      }

      const isLikelyMissingRoute = response.status === 404 && !parsedAsJson;
      if (isLikelyMissingRoute && candidate !== candidates[candidates.length - 1]) {
        continue;
      }

      if (!response.ok) {
        const detail = formatErrorDetail(data?.detail);
        const base = data?.error || `Request failed (${response.status})`;
        throw new Error(detail ? `${base} - ${detail}` : base);
      }

      if (text && !parsedAsJson) {
        const snippet = text.replace(/\s+/g, " ").slice(0, 120);
        throw new Error(`Non-JSON response (${response.status}): ${snippet}`);
      }

      return data;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error("Request failed.");
}

function SummaryPill({ label, value }) {
  return (
    <div className="summary-pill">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function PersonCard({ person, isSelected, onClick }) {
  return (
    <button className={`person-card ${isSelected ? "selected" : ""}`} onClick={onClick} type="button">
      <div className="person-card-head">
        <h3>{formatPersonName(person)}</h3>
        <span>ID {person.id}</span>
      </div>
      <p>{person.court || person.fjc_id || "Court/ID data unavailable"}</p>
      <div className="person-tags">
        <span>{person.gender || "Gender N/A"}</span>
        <span>{person.race || "Race N/A"}</span>
        <span>{person.has_photo ? "Photo: yes" : "Photo: no"}</span>
      </div>
    </button>
  );
}

function ProfileSection({ title, items }) {
  return (
    <section className="profile-section">
      <h4>{title}</h4>
      {items.length === 0 ? (
        <p className="empty-row">No records found.</p>
      ) : (
        <div className="profile-grid">
          {items.map((item, index) => (
            <pre key={`${title}-${index}`}>{JSON.stringify(item, null, 2)}</pre>
          ))}
        </div>
      )}
    </section>
  );
}

export default function App() {
  const [name, setName] = useState("");
  const [maxPeople, setMaxPeople] = useState(5);
  const [includeAliases, setIncludeAliases] = useState(false);
  const [includeSources, setIncludeSources] = useState(false);
  const [filterText, setFilterText] = useState("");

  const [searchLoading, setSearchLoading] = useState(false);
  const [profileLoadingId, setProfileLoadingId] = useState(null);
  const [error, setError] = useState("");
  const [people, setPeople] = useState([]);
  const [selectedPersonId, setSelectedPersonId] = useState(null);
  const [profilesByPerson, setProfilesByPerson] = useState({});

  const [schemaEndpoint, setSchemaEndpoint] = useState("people");
  const [schemaLoading, setSchemaLoading] = useState(false);
  const [schemaResponse, setSchemaResponse] = useState(null);

  const activeProfile = useMemo(() => {
    if (!selectedPersonId) {
      return null;
    }
    return profilesByPerson[selectedPersonId] || null;
  }, [profilesByPerson, selectedPersonId]);

  async function runSearch(event) {
    event.preventDefault();
    setError("");
    setSearchLoading(true);

    try {
      const params = new URLSearchParams();
      if (name.trim()) {
        params.set("name", name.trim());
      }
      params.set("maxPeople", String(maxPeople));
      params.set("includeAliases", includeAliases ? "true" : "false");
      parseFilterText(filterText).forEach((filterEntry) => params.append("filter", filterEntry));

      const query = params.toString();
      const data = await fetchJson([
        `/api/people/search?${query}`,
        `/api/people-search?${query}`
      ]);
      setPeople(data.results || []);

      if (data.results?.length) {
        setSelectedPersonId(data.results[0].id);
        await loadProfile(data.results[0].id);
      } else {
        setSelectedPersonId(null);
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSearchLoading(false);
    }
  }

  async function loadProfile(personId) {
    if (!personId) {
      return;
    }
    if (profilesByPerson[personId]) {
      setSelectedPersonId(personId);
      return;
    }

    setProfileLoadingId(personId);
    setError("");

    try {
      const params = new URLSearchParams();
      params.set("includeSources", includeSources ? "true" : "false");
      const query = params.toString();
      const profile = await fetchJson([
        `/api/people/${personId}/profile?${query}`,
        `/api/person-profile?personId=${personId}&${query}`
      ]);
      setProfilesByPerson((existing) => ({ ...existing, [personId]: profile }));
      setSelectedPersonId(personId);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setProfileLoadingId(null);
    }
  }

  async function loadSchema() {
    setError("");
    setSchemaLoading(true);
    try {
      const data = await fetchJson([
        `/api/endpoints/${schemaEndpoint}/options`,
        `/api/endpoint-options?endpoint=${encodeURIComponent(schemaEndpoint)}`
      ]);
      setSchemaResponse(data);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSchemaLoading(false);
    }
  }

  return (
    <div className="app-shell">
      <div className="glow orb-a" />
      <div className="glow orb-b" />
      <header className="hero">
        <p>COURTLISTENER RESEARCH STUDIO</p>
        <h1>Judge Researcher</h1>
        <div className="summary">
          <SummaryPill label="People loaded" value={people.length} />
          <SummaryPill label="Selected profile" value={selectedPersonId || "None"} />
          <SummaryPill label="Alias filter" value={includeAliases ? "Included" : "Excluded"} />
        </div>
      </header>

      <main className="layout">
        <section className="panel form-panel">
          <h2>Judge Search</h2>
          <form onSubmit={runSearch}>
            <label>
              Name
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. Sonia Sotomayor"
              />
            </label>

            <label>
              Max people
              <input
                type="number"
                min="1"
                max="50"
                value={maxPeople}
                onChange={(event) => setMaxPeople(Number(event.target.value || 1))}
              />
            </label>

            <label>
              Additional filters (one per line, `key=value`)
              <textarea
                rows={4}
                value={filterText}
                onChange={(event) => setFilterText(event.target.value)}
                placeholder={"educations__school__name__contains=Rochester\ngender=f"}
              />
            </label>

            <div className="toggle-row">
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={includeAliases}
                  onChange={(event) => setIncludeAliases(event.target.checked)}
                />
                Include alias records
              </label>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={includeSources}
                  onChange={(event) => setIncludeSources(event.target.checked)}
                />
                Include sources in profiles
              </label>
            </div>

            <button disabled={searchLoading} type="submit">
              {searchLoading ? "Searching..." : "Search Judges"}
            </button>
          </form>
        </section>

        <section className="panel results-panel">
          <h2>Results</h2>
          {people.length === 0 ? (
            <p className="empty-row">Run a search to load judges.</p>
          ) : (
            <div className="person-list">
              {people.map((person) => (
                <PersonCard
                  key={person.id}
                  person={person}
                  isSelected={selectedPersonId === person.id}
                  onClick={() => loadProfile(person.id)}
                />
              ))}
            </div>
          )}
        </section>

        <section className="panel profile-panel">
          <h2>Profile</h2>
          {profileLoadingId ? <p className="empty-row">Loading profile {profileLoadingId}...</p> : null}
          {!activeProfile && !profileLoadingId ? <p className="empty-row">Select a person to view details.</p> : null}
          {activeProfile ? (
            <>
              <div className="profile-head">
                <h3>{formatPersonName(activeProfile.person) || "Unnamed person"}</h3>
                <span>ID {activeProfile.person?.id}</span>
              </div>
              <pre>{JSON.stringify(activeProfile.person, null, 2)}</pre>
              <ProfileSection title="Positions" items={activeProfile.positions || []} />
              <ProfileSection
                title="Political Affiliations"
                items={activeProfile.political_affiliations || []}
              />
              <ProfileSection title="Educations" items={activeProfile.educations || []} />
              <ProfileSection title="ABA Ratings" items={activeProfile.aba_ratings || []} />
              <ProfileSection title="Retention Events" items={activeProfile.retention_events || []} />
              {includeSources ? <ProfileSection title="Sources" items={activeProfile.sources || []} /> : null}
            </>
          ) : null}
        </section>

        <section className="panel schema-panel">
          <h2>Endpoint Metadata (OPTIONS)</h2>
          <div className="schema-row">
            <select value={schemaEndpoint} onChange={(event) => setSchemaEndpoint(event.target.value)}>
              {endpointChoices.map((endpoint) => (
                <option key={endpoint} value={endpoint}>
                  {endpoint}
                </option>
              ))}
            </select>
            <button onClick={loadSchema} disabled={schemaLoading} type="button">
              {schemaLoading ? "Loading..." : "Fetch Schema"}
            </button>
          </div>
          {schemaResponse ? <pre>{JSON.stringify(schemaResponse, null, 2)}</pre> : <p className="empty-row">No schema loaded yet.</p>}
        </section>
      </main>

      {error ? <aside className="error-banner">{error}</aside> : null}
    </div>
  );
}
