import type { Avatar } from "../state/appData.ts";

export function AvatarFace({
  avatar,
  small = false,
}: {
  avatar: Avatar;
  small?: boolean;
}) {
  return (
    <div
      className={`avatar-face${small ? " avatar-small" : ""}`}
      style={
        {
          "--hair": avatar.hair,
          "--skin": avatar.skin,
          "--outfit": avatar.outfit,
        } as React.CSSProperties
      }
    >
      <div className="avatar-hair" />
      <div className="avatar-ear ear-left" />
      <div className="avatar-ear ear-right" />
      <div className="avatar-head">
        <i className="eye left-eye" />
        <i className="eye right-eye" />
        <i className="smile" />
      </div>
      <div className="avatar-neck" />
      <div className="avatar-body" />
    </div>
  );
}
