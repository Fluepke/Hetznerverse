# frozen_string_literal: true

require 'ipaddr'

module HetznerFederationGate
  ALLOWLIST = '/etc/nginx/hetzner-signup-prefixes.conf'
  FEDERATION_MEDIA_TYPE = %r{(?:\A|[,;\s])application/(?:activity\+json|ld\+json|jrd\+json|xrd\+xml)(?=[,;\s]|\z)}i

  class OutboundDenied < HTTP::Error; end

  class Prefixes
    def initialize
      @lock = Mutex.new
    end

    def include?(ip)
      address = IPAddr.new(ip).native

      @lock.synchronize do
        File.open(ALLOWLIST) do |file|
          stat = file.stat
          version = [stat.ino, stat.mtime, stat.size]
          if @version != version
            prefixes = file.each_line.filter_map do |line|
              prefix, action = line.split('#', 2).first.to_s.split
              next unless prefix

              raise ArgumentError, 'Invalid Hetzner allowlist entry' unless action == '1;'

              IPAddr.new(prefix)
            end
            @prefixes = prefixes.freeze
            @version = version
          end
        end

        @prefixes.any? { |prefix| prefix.include?(address) }
      end
    rescue SystemCallError, ArgumentError => error
      Rails.logger.error("Could not read the Hetzner federation allowlist: #{error.message}")
      false
    end
  end

  PREFIXES = Prefixes.new

  class << self
    attr_accessor :socket_class
  end

  module SocketPolicy
    def check_private_address(address, host)
      unless PREFIXES.include?(address)
        raise OutboundDenied, "ActivityPub endpoint #{host} resolved to a non-Hetzner IP (#{address})"
      end

      super
    end
  end

  module Outbound
    def perform(...)
      return super unless federation_request?

      if @options[:socket_class] != Request::Socket
        raise OutboundDenied, 'ActivityPub requires a direct connection to a Hetzner IP'
      end

      # A generic pooled connection may have been opened before the IP was checked.
      @http_client = Request.http_client
      @options[:socket_class] = HetznerFederationGate.socket_class

      begin
        super
      ensure
        @http_client.close
      end
    end

    private

    def federation_request?
      signing_keypair.present? || @headers.any? do |name, value|
        (name.casecmp?('Accept') || name.casecmp?('Content-Type')) && FEDERATION_MEDIA_TYPE.match?(value.to_s)
      end
    end
  end

  module Delivery
    private

    def perform_request
      super
    rescue OutboundDenied
      # An intentional policy denial is not a delivery outage and should not be retried.
      @unsalvageable = true
    end
  end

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
  unless gate.socket_class&.superclass == Request::Socket
    gate.socket_class = Class.new(Request::Socket)
    gate.socket_class.singleton_class.prepend(gate::SocketPolicy)
  end
  Request.prepend(gate::Outbound)
  ActivityPub::DeliveryWorker.prepend(gate::Delivery)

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
