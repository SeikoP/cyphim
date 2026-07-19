import type { CSSProperties } from "react";
import type { PlayerServer } from "../../domain/media/playback-sources";
import { groupSourceServers, type SourceServerGroup } from "./source-server-groups";
import "./SourceServerSelector.css";

interface SourceServerSelectorProps {
  servers: PlayerServer[];
  selectedServerName: string;
  onSelectServer: (serverName: string) => void;
}

type SourceSwitchStyle = CSSProperties & {
  "--cp-source-count": number;
  "--cp-source-index": number;
};

type SourceServerGroupRowProps = Omit<SourceServerSelectorProps, "servers"> & { group: SourceServerGroup };

function SourceServerGroupRow({ group, selectedServerName, onSelectServer }: SourceServerGroupRowProps) {
  if (group.options.length === 1) {
    const option = group.options[0];
    return (
      <button
        type="button"
        className="cp-source-single"
        aria-pressed={option.server.name === selectedServerName}
        onClick={() => onSelectServer(option.server.name)}
      >
        {group.provider} · {option.label}
      </button>
    );
  }

  const activeIndex = Math.max(0, group.options.findIndex(({ server }) => server.name === selectedServerName));
  const style: SourceSwitchStyle = { "--cp-source-count": group.options.length, "--cp-source-index": activeIndex };
  return (
    <div className="cp-source-group">
      <span className="cp-source-provider">{group.provider}</span>
      <div className="cp-source-switch" role="group" aria-label={`Nguồn ${group.provider}`} style={style}>
        <span className="cp-source-switch-indicator" aria-hidden="true" />
        {group.options.map(({ label, server }) => (
          <button
            key={server.name}
            type="button"
            aria-label={`${group.provider} · ${label}`}
            aria-pressed={server.name === selectedServerName}
            onClick={() => onSelectServer(server.name)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SourceServerSelector({ servers, selectedServerName, onSelectServer }: SourceServerSelectorProps) {
  const groups = groupSourceServers(servers);
  return (
    <div className="cp-source-selector" aria-label="Chọn nguồn phát">
      {groups.map((group) => (
        <SourceServerGroupRow
          key={group.provider}
          group={group}
          selectedServerName={selectedServerName}
          onSelectServer={onSelectServer}
        />
      ))}
    </div>
  );
}
