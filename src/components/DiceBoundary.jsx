import { Component } from 'react';

/** Shows a notice in place of the dice when they can't be drawn, as where WebGL 2 is missing or off. */
export default class DiceBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <p className="dice-error" role="alert">
        This browser can't show the 3D dice. Try turning on hardware acceleration, or use another browser.
      </p>
    );
  }
}
