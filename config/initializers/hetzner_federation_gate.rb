# frozen_string_literal: true

module HetznerFederationGate
  module Inbound
    private

    def require_hetzner_federation_ip
      return if request.headers['X-Hetzner-Signup-Allowed'] == '1'

      render json: { error: 'ActivityPub is only available from a genuine Hetzner IP address.' }, status: :forbidden
    end

    def require_hetzner_federation_ip_for_json
      require_hetzner_federation_ip if request.format.json?
    end
  end
end

Rails.application.config.to_prepare do
  gate = HetznerFederationGate
  [ActivityPub::BaseController, CollectionItemsController, EmojisController,
   WellKnown::WebfingerController, WellKnown::HostMetaController].each do |controller|
    controller.include(gate::Inbound)
    controller.prepend_before_action(:require_hetzner_federation_ip)
  end

  [AccountsController, StatusesController, CollectionsController, FollowerAccountsController,
   FollowingAccountsController, TagsController].each do |controller|
    controller.include(gate::Inbound)
    controller.prepend_before_action(:require_hetzner_federation_ip_for_json)
  end

  StatusesController.prepend_before_action(:require_hetzner_federation_ip, only: :activity)
end
