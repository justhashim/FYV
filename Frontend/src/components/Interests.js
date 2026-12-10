import Icon from './Icon';

const options = [
  'Music', 'Art', 'Poetry', 'Dance', 'Photography', 'Cooking', 'Reading',
  'Writing', 'Traveling', 'Technology', 'Gaming', 'Fitness', 'Movies',
  'Yoga', 'Nature', 'Sports', 'Fashion', 'Animals', 'Science', 'Theater',
];

// The API writes interests separately from the user record and has no read endpoint.
export function savedInterests(userId) {
  try {
    const interests = JSON.parse(localStorage.getItem(`fyv-interests:${userId}`));
    return Array.isArray(interests) ? interests : [];
  } catch {
    return [];
  }
}

export function rememberInterests(userId, interests) {
  localStorage.setItem(`fyv-interests:${userId}`, JSON.stringify(interests));
}

export default function Interests({ selected, onToggle, error }) {
  return (
    <fieldset aria-describedby={error ? 'interest-error' : undefined}>
      <legend>Your interests</legend>
      <div className="chips">
        {[...new Set([...options, ...selected])].map((interest) => (
          <button key={interest} className="chip" type="button"
            aria-pressed={selected.includes(interest)} onClick={() => onToggle(interest)}>
            <Icon name="check" />
            {interest}
          </button>
        ))}
      </div>
      {error && <p className="field-error" id="interest-error" role="alert">{error}</p>}
    </fieldset>
  );
}
