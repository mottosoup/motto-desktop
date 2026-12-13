import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon.js";
import { coverImage } from "../images.js";
import { demoPublisher, followPublisher, parsePublisherLink } from "../publishers.js";

export function Welcome() {
  const navigate = useNavigate();
  const demo = demoPublisher;
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  function open() {
    const trimmed = value.trim();
    if (!trimmed) {
      setError("Paste a publisher link, address, or chapter link.");
      return;
    }
    const chapter = trimmed.match(/0x[0-9a-fA-F]{64}/)?.[0];
    if (chapter) {
      navigate(`/chapter/${chapter}`);
      return;
    }
    const address = parsePublisherLink(trimmed);
    if (address) {
      const profile = demoPublisher?.address === address ? demoPublisher : undefined;
      followPublisher(
        profile ?? {
          address,
          name: `${address.slice(0, 6)}…${address.slice(-4)}`,
          handle: address.slice(0, 6),
          bio: "Independent publisher",
          accent: "mint",
        },
      );
      navigate(`/publisher/${address}`);
      return;
    }
    if (demoPublisher && trimmed.toLowerCase() === demoPublisher.handle.toLowerCase()) {
      followPublisher(demoPublisher);
      navigate(`/publisher/${demoPublisher.address}`);
      return;
    }
    setError("That doesn’t match a publisher address, invite link, or chapter link.");
  }

  return (
    <section className="screen welcome">
      <div className="welcome-art">
        <img className="welcome-cover one" src={coverImage("welcome-signal", 300, 450)} alt="" />
        <img className="welcome-cover two" src={coverImage("welcome-static", 300, 450)} alt="" />
        <img className="welcome-cover three" src={coverImage("welcome-relay", 300, 450)} alt="" />
      </div>
      <div className="welcome-copy-wrap">
        <p className="eyebrow">Independent publishers</p>
        <h1 className="welcome-h1">Find your shelf.</h1>
        <p className="welcome-copy">
          Follow a publisher to see their stories. Your library stays yours, even if you unfollow.
        </p>

        <div className="code-card">
          <label htmlFor="publisher-link">Publisher link, address, or chapter link</label>
          <div className="code-row">
            <input
              id="publisher-link"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="0x… or motto://chapter/…"
              onKeyDown={(event) => {
                if (event.key === "Enter") open();
              }}
            />
            <button className="btn compact" onClick={open}>Open</button>
          </div>
          {error ? <p className="field-error">{error}</p> : null}
          <p className="field-hint">There is no global directory. Publishers share these links directly.</p>
        </div>

        {demo ? (
          <button
            className="text-btn demo-link"
            onClick={() => {
              followPublisher(demo);
              navigate(`/publisher/${demo.address}`);
            }}
          >
            Try the hosted demo publisher <Icon name="next" />
          </button>
        ) : null}

        <div className="welcome-foot">
          <Icon name="shield" />
          <span>No wallet needed to follow or read free chapters.</span>
        </div>
      </div>
    </section>
  );
}
