'use strict';

const {Component}=require('react');

// Without a boundary, one failed render closes the whole app. If stored data is
// the cause, it would close again on every launch. Keep the failure to one part
// of the screen, with a way out of it.
class Guard extends Component {
  constructor(props) {
    super(props);
    this.state={failed:0,broken:false};
    this.retry=()=>this.setState({broken:false});
  }
  static getDerivedStateFromError() {return {broken:true};}
  componentDidCatch() {this.setState(old=>({failed:old.failed+1}));}
  componentDidUpdate(before) {
    if (this.state.broken&&before.resetKey!==this.props.resetKey) this.retry();
  }
  render() {
    return this.state.broken?this.props.fallback(this.retry,this.state.failed):this.props.children;
  }
}

module.exports={Guard};
