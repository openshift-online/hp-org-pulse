import { describe, expect, it } from 'vitest'
import { OPENSHIFT_EDGE_COMPONENTS, OPENSHIFT_EDGE_PROJECTS, inOpenShiftEdgeComponent } from '../../../client/common/openshiftEdge.js'

describe('OpenShift Edge scope', () => {
  it('lists the Edge Jira projects and the exact Edge OCPBUGS component names', () => {
    expect(OPENSHIFT_EDGE_PROJECTS).toEqual(['OCPEDGE', 'USHIFT'])
    expect(OPENSHIFT_EDGE_COMPONENTS).toEqual([
      'MicroShift', 'Installer / Single Node OpenShift',
      'Two Node Fencing', 'Two Node with Arbiter',
      'Logical Volume Manager Storage',
      'Topology Transitions'
    ])
  })

  it('matches OCPBUGS issues in exact Edge components whatever their type', () => {
    for (const issueType of ['Bug', 'Story', null, undefined]) {
      expect(inOpenShiftEdgeComponent({ project: 'OCPBUGS', issueType, components: ['MicroShift'] })).toBe(true)
    }
    expect(inOpenShiftEdgeComponent({ project: 'CNTRLPLANE', components: ['MicroShift'] })).toBe(false)
    expect(inOpenShiftEdgeComponent({ project: 'USHIFT', components: ['MicroShift'] })).toBe(false)
    expect(inOpenShiftEdgeComponent({ project: 'OCPBUGS', components: ['microshift'] })).toBe(false)
    expect(inOpenShiftEdgeComponent({ project: 'OCPBUGS' })).toBe(false)
  })
})
