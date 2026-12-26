import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

import { OPENSHIFT_EDGE_PROJECTS } from '../../../client/common/openshiftEdge.js'

const { REPO_TEAMS, AGENT_REPOS, REPO_TEAM_BY_NAME, TEAM_REPOS } = require('../../../server/solve/github/prs')
const { PROJECTS } = require('../../../server/solve/jira/fetcher')

const here = dirname(fileURLToPath(import.meta.url))
const vuePath = resolve(here, '../../../client/solve/components/AgentContent.vue')

function clientTeamKeys() {
  const vue = readFileSync(vuePath, 'utf8')
  const block = vue.match(/const TEAMS = \[([\s\S]*?)\n\];/)
  if (!block) throw new Error('TEAMS list not found in AgentContent.vue')
  return [...block[1].matchAll(/key: '([^']+)'/g)].map(m => m[1])
}

describe('REPO_TEAMS', () => {
  it('derives one entry per repo from TEAM_REPOS', () => {
    const declared = Object.values(TEAM_REPOS).reduce((n, r) => n + r.length, 0)
    expect(REPO_TEAMS).toHaveLength(declared)
  })

  it('lists every repo exactly once', () => {
    expect(new Set(AGENT_REPOS).size).toBe(AGENT_REPOS.length)
  })

  it('fully qualifies every repo under its GitHub org', () => {
    for (const { repo } of REPO_TEAMS) {
      expect(repo).toMatch(/^(?:openshift(?:-online)?|package-operator|terraform-redhat|stackrox|ComplianceAsCode|Azure)\/[A-Za-z0-9][A-Za-z0-9._-]*$/)
    }
  })

  it('wires the ACS and ARO repos to their teams and leaves shared repos alone', () => {
    expect(TEAM_REPOS.acs).toEqual(['stackrox/stackrox', 'ComplianceAsCode/compliance-operator'])
    expect(TEAM_REPOS.aro).toEqual(['Azure/ARO-HCP', 'Azure/ARO-RP', 'openshift-online/aro-hcp-clusters-service'])
    for (const team of ['acs', 'aro']) {
      for (const repo of TEAM_REPOS[team]) expect(REPO_TEAM_BY_NAME[repo]).toBe(team)
    }
    expect(REPO_TEAM_BY_NAME['openshift/hypershift']).toBe('hypershift')
    expect(AGENT_REPOS).not.toContain('openshift/release')
  })

  it('maps every repo back to its team', () => {
    for (const { repo, team } of REPO_TEAMS) {
      expect(REPO_TEAM_BY_NAME[repo]).toBe(team)
    }
  })

  it('keeps the teams that already had repos wired up', () => {
    expect(REPO_TEAM_BY_NAME['openshift/machine-config-operator']).toBe('mco')
    expect(REPO_TEAM_BY_NAME['openshift/cluster-ingress-operator']).toBe('ingress')
    expect(REPO_TEAM_BY_NAME['openshift/installer']).toBe('installer')
    expect(REPO_TEAM_BY_NAME['openshift/hypershift']).toBe('hypershift')
    expect(REPO_TEAM_BY_NAME['openshift/origin']).toBe('trt')
  })

  it('puts the OTA repos in their own team', () => {
    expect(TEAM_REPOS.ota).toEqual(['cluster-version-operator', 'cincinnati-graph-data'])
    expect(REPO_TEAM_BY_NAME['openshift/cluster-version-operator']).toBe('ota')
    expect(REPO_TEAM_BY_NAME['openshift/cincinnati-graph-data']).toBe('ota')
  })

  it('tracks the ROSA repos in the openshift-online org', () => {
    const repos = [
      'openshift-online/rosa-clusters-service',
      'openshift-online/rosa-account-manager-service',
      'openshift-online/rosa-service-log',
      'openshift-online/access-transparency-service',
      'openshift-online/ocm-api-model',
      'openshift-online/ocm-sdk-go',
      'openshift-online/ocm-service-common',
      'openshift-online/ocm-common',
      'openshift-online/rosa-clusters-cleaner',
      'openshift-online/rosa-backend-tests',
      'openshift-online/rosa-hcm-deployment',
      'openshift-online/ocm-api-metamodel',
      'openshift-online/ocm-cli',
      'openshift/addon-operator',
      'openshift/aws-account-operator',
      'openshift/aws-vpce-operator',
      'openshift/certman-operator',
      'openshift/configure-alertmanager-operator',
      'openshift/deadmanssnitch-operator',
      'openshift/dedicated-admin-operator',
      'openshift/gcp-project-operator',
      'openshift/managed-cluster-validating-webhooks',
      'openshift/managed-node-metadata-operator',
      'openshift/managed-upgrade-operator',
      'openshift/managed-velero-operator',
      'openshift/ocm-agent-operator',
      'package-operator/package-operator',
      'openshift/pagerduty-operator',
      'openshift/rbac-permissions-operator',
      'openshift/route-monitor-operator',
      'openshift/rosa',
      'openshift-online/osd-fleet-manager',
      'terraform-redhat/terraform-rhcs-rosa-hcp',
      'terraform-redhat/terraform-rhcs-rosa-classic'
    ]
    expect(TEAM_REPOS['rosa-services']).toEqual(repos)
    for (const repo of repos) {
      expect(AGENT_REPOS).toContain(repo)
      expect(REPO_TEAM_BY_NAME[repo]).toBe('rosa-services')
    }
  })

  it('wires Edge & Ecosystem repos to edge-ecosystem', () => {
    // Edge
    expect(REPO_TEAM_BY_NAME['openshift/microshift']).toBe('edge-ecosystem')
    expect(REPO_TEAM_BY_NAME['openshift/lvm-operator']).toBe('edge-ecosystem')
    // Metal Platform
    expect(REPO_TEAM_BY_NAME['openshift/baremetal-operator']).toBe('edge-ecosystem')
    expect(REPO_TEAM_BY_NAME['openshift/ironic-image']).toBe('edge-ecosystem')
    // Multi Architecture
    expect(REPO_TEAM_BY_NAME['openshift/multiarch-tuning-operator']).toBe('edge-ecosystem')
    // CID
    expect(REPO_TEAM_BY_NAME['openshift/mirror-gui']).toBe('edge-ecosystem')
  })

  it('assigns all openshift OAPE repositories exclusively to OAPE', () => {
    const repos = [
      'must-gather-operator', 'must-gather', 'must-gather-clean',
      'cert-manager-operator', 'jetstack-cert-manager', 'cert-manager-trust-manager',
      'cert-manager-istio-csr', 'cert-manager-approver-policy', 'cert-manager-operator-release',
      'external-secrets-operator', 'external-secrets', 'external-secrets-bitwarden-sdk-server',
      'external-secrets-operator-release', 'intelliaide-lightspeed-skills',
      'ocp-release-operator-sdk', 'ansible-operator-plugins',
      'secrets-store-csi-driver-operator', 'secrets-store-csi-driver',
      'zero-trust-workload-identity-manager', 'zero-trust-workload-identity-manager-release',
      'spiffe-spire-controller-manager', 'spiffe-spiffe-csi', 'spiffe-spiffe-helper',
      'spiffe-spire', 'spiffe-go-spiffe', 'ocp-secrets-management-console'
    ].map(name => `openshift/${name}`)

    expect(TEAM_REPOS.oape).toHaveLength(26)
    for (const repo of repos) {
      expect(REPO_TEAMS.filter(entry => entry.repo === repo)).toEqual([{ repo, team: 'oape' }])
      expect(REPO_TEAM_BY_NAME[repo]).toBe('oape')
    }
  })

  it('wires the repos touched by cross-repo bot bumps to their owning teams', () => {
    expect(REPO_TEAM_BY_NAME['openshift/oauth-server']).toBe('kube-api')
    expect(REPO_TEAM_BY_NAME['openshift/cluster-kube-scheduler-operator']).toBe('kube-api')
    expect(REPO_TEAM_BY_NAME['openshift/aws-ebs-csi-driver']).toBe('storage')
    expect(REPO_TEAM_BY_NAME['openshift/cluster-api-provider-aws']).toBe('machine-api')
    expect(REPO_TEAM_BY_NAME['openshift/coredns']).toBe('ingress')
    expect(REPO_TEAM_BY_NAME['openshift/whereabouts-cni']).toBe('networking')
    expect(REPO_TEAM_BY_NAME['openshift/aws-karpenter-provider-aws']).toBe('hypershift')
    expect(REPO_TEAM_BY_NAME['openshift/baremetal-runtimecfg']).toBe('edge-ecosystem')
    expect(REPO_TEAM_BY_NAME['openshift/thanos']).toBe('monitoring')
    expect(REPO_TEAM_BY_NAME['openshift/builder']).toBe('builds')
  })

  it('maps repositories to their configured teams', () => {
    expect(REPO_TEAM_BY_NAME['openshift/secrets-store-csi-driver']).toBe('oape')
    expect(REPO_TEAM_BY_NAME['openshift/oc-mirror']).toBe('cluster-lifecycle')
    expect(REPO_TEAM_BY_NAME['openshift/installer']).toBe('installer')
    expect(REPO_TEAM_BY_NAME['openshift/hypershift']).toBe('hypershift')
    expect(REPO_TEAM_BY_NAME['openshift/must-gather']).toBe('oape')
  })

  it('excludes the SRE-platform and lightspeed repos', () => {
    const excluded = [
      'osd-network-verifier', 'managed-cluster-config',
      'managed-notifications', 'ocm-agent',
      'lightspeed-agentic-operator', 'lightspeed-agentic-sandbox'
    ]
    for (const name of excluded) {
      expect(AGENT_REPOS).not.toContain(`openshift/${name}`)
    }
  })

  it('gives every team a matching button in the client TEAMS list', () => {
    const clientKeys = clientTeamKeys()
    for (const team of Object.keys(TEAM_REPOS)) {
      expect(clientKeys).toContain(team)
    }
  })
})

describe('OpenShift Edge scope', () => {
  it('keeps every Edge project the Solve view matches in the Solve Jira intake', () => {
    for (const project of OPENSHIFT_EDGE_PROJECTS) expect(PROJECTS).toContain(project)
  })
})
