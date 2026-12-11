const listingTypes = ["For sale", "Free / Donate", "Trade"];

export default function ListingTypeField({ value, onChange }) {
  return (
    <fieldset className="listing-type-field">
      <legend className="field-label">Listing type</legend>
      <div className="type-buttons">
        {listingTypes.map((type) => (
          <label key={type}>
            <input
              className="sr-only"
              type="radio"
              name="listingType"
              value={type}
              checked={value === type}
              onChange={() => onChange(type)}
            />
            <span>{type}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
